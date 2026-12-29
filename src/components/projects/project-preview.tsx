'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { TiltFrame } from '@/components/ui/tilt-frame';
import { useMotionPreference } from '@/hooks/use-motion-preference';
import type { LaptopPreview } from '@/data/project-previews';
import type { createDeviceScene } from '@/components/three/devices/device-scene';
import { modelCache, registerPreview } from '@/components/three/devices/device-resources';
import styles from './project-preview.module.css';

interface Props {
  config: LaptopPreview | { kind: 'static' };
  label: string;
  children: ReactNode;
}

export function ProjectPreview({ config, label, children }: Props) {
  const poster = <TiltFrame chromeLabel={label}>{children}</TiltFrame>;
  return config.kind === 'static' ? poster : (
    <Laptop key={config.model} model={config.model} label={label}>{poster}</Laptop>
  );
}

type Stage = 'poster' | 'loading' | 'ready' | 'failed';
type Device = Awaited<ReturnType<typeof createDeviceScene>>;

function Laptop({ model, label, children }: Omit<Props, 'config'> & { model: string }) {
  const root = useRef<HTMLDivElement>(null);
  const mount = useRef<HTMLDivElement>(null);
  const opened = useRef(false);
  const failed = useRef(false);
  const reduced = useMotionPreference();
  const [stage, setStage] = useState<Stage>('poster');

  useEffect(() => {
    const host = root.current!;
    const slot = mount.current!;
    const image = host.querySelector('img')!;
    if (reduced || failed.current || !window.IntersectionObserver || !window.ResizeObserver) return;
    const network = (navigator as Navigator & {
      connection?: Partial<EventTarget> & { saveData?: boolean };
    }).connection;
    const forced = window.matchMedia('(forced-colors: active)');
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const lifetime = new AbortController();
    const options = { signal: lifetime.signal };
    let current: AbortController | undefined;
    let device: Device;
    let away = false;
    let near = false;
    let visible = false;

    // Each controller is a unique generation, including StrictMode remounts.
    const requestSlot = registerPreview(granted => {
      if (granted) {
        current = new AbortController();
        setStage('loading');
        void prepare(current.signal);
      } else {
        current?.abort();
        current = undefined;
        device = undefined;
        slot.replaceChildren();
        if (!lifetime.signal.aborted) setStage(failed.current ? 'failed' : 'poster');
      }
    });

    async function prepare(signal: AbortSignal) {
      function fail() {
        if (signal.aborted) return;
        failed.current = true;
        requestSlot(false, false);
      }
      try {
        const [{ createDeviceScene }, bytes] = await Promise.all([
          import('@/components/three/devices/device-scene'),
          modelCache.read(model, signal),
          image.decode(),
        ]);
        if (signal.aborted) return;
        const canvas = document.createElement('canvas');
        canvas.setAttribute('aria-hidden', 'true');
        slot.append(canvas);
        const created = await createDeviceScene({
          canvas, host, image, bytes: bytes.slice(0), signal, opened: opened.current, onFailure: fail,
          onReady() {
            if (signal.aborted) return;
            modelCache.remember(model, bytes);
            opened.current = true;
            setStage('ready');
          },
        });
        if (signal.aborted) return;
        device = created;
        update();
      } catch {
        fail();
      }
    }

    function update() {
      if (lifetime.signal.aborted || failed.current) return;
      const eligible = near && !away && !document.hidden && !forced.matches &&
        !motion.matches && !network?.saveData && host.clientWidth >= 312 && host.clientHeight > 0;
      requestSlot(eligible, eligible && visible);
      device?.setActive(eligible && visible);
    }

    const preload = new IntersectionObserver(entries => {
      near = entries[entries.length - 1].isIntersecting;
      update();
    }, { rootMargin: '200px 0px' });
    const viewport = new IntersectionObserver(entries => {
      const entry = entries[entries.length - 1];
      visible = entry.isIntersecting && entry.intersectionRatio > 0;
      update();
    }, { threshold: [0, 0.001] });
    function observePosition() {
      // A restored document may have different scroll offsets and media.
      preload.disconnect();
      viewport.disconnect();
      near = visible = false;
      preload.observe(host);
      viewport.observe(host);
    }
    const resize = new ResizeObserver(update);
    observePosition();
    resize.observe(host);
    forced.addEventListener('change', update, options);
    motion.addEventListener('change', update, options);
    network?.addEventListener?.('change', update, options);
    document.addEventListener('visibilitychange', update, options);
    window.addEventListener('pagehide', () => {
      away = true;
      update();
    }, options);
    window.addEventListener('pageshow', event => {
      if (!away && !event.persisted) return;
      away = false;
      observePosition();
      update();
    }, options);
    return () => {
      lifetime.abort();
      preload.disconnect();
      viewport.disconnect();
      resize.disconnect();
      requestSlot(false, false);
      setStage(failed.current ? 'failed' : 'poster');
    };
  }, [model, reduced]);

  return (
    <div ref={root} className={styles.preview} data-preview-state={reduced ? 'poster' : stage}>
      <div className={styles.poster}>{children}</div>
      <div className={styles.device} aria-hidden="true">
        <div className={styles.surface} ref={mount} />
        <span className={styles.caption}>{label}</span>
      </div>
    </div>
  );
}
