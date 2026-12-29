'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { TiltFrame } from '@/components/ui/tilt-frame';
import { useMotionPreference } from '@/hooks/use-motion-preference';
import type { LaptopPreview } from '@/data/project-previews';
import type { createDeviceScene } from '@/components/three/devices/device-scene';
import styles from './project-preview.module.css';

interface Props {
  config: LaptopPreview | { kind: 'static' };
  label: string;
  children: ReactNode;
}

export function ProjectPreview({ config, label, children }: Props) {
  const poster = <TiltFrame chromeLabel={label}>{children}</TiltFrame>;
  return config.kind === 'static' ? poster : (
    <Laptop model={config.model} label={label}>{poster}</Laptop>
  );
}

type Stage = 'poster' | 'loading' | 'ready' | 'failed';
type Device = Awaited<ReturnType<typeof createDeviceScene>>;

function Laptop({ model, label, children }: Omit<Props, 'config'> & { model: string }) {
  const root = useRef<HTMLDivElement>(null);
  const mount = useRef<HTMLDivElement>(null);
  const opened = useRef(false);
  const reduced = useMotionPreference();
  const [stage, setStage] = useState<Stage>('poster');

  useEffect(() => {
    const host = root.current!;
    const slot = mount.current!;
    const image = host.querySelector('img')!;
    const network = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (reduced || network?.saveData || !window.IntersectionObserver || !window.ResizeObserver) return;

    const forced = window.matchMedia('(forced-colors: active)');
    let current: AbortController | undefined;
    let device: Device;
    let failed = false;
    let near = false;
    let visible = false;

    function release() {
      current?.abort();
      current = undefined;
      device = undefined;
      slot.replaceChildren();
    }

    async function prepare(signal: AbortSignal) {
      function fail() {
        if (signal.aborted) return;
        failed = true;
        release();
        setStage('failed');
      }
      try {
        const [{ createDeviceScene }, bytes] = await Promise.all([
          import('@/components/three/devices/device-scene'),
          fetch(model, { signal }).then(response => {
            if (!response.ok) throw new Error('Model unavailable');
            return response.arrayBuffer();
          }),
          image.decode(),
        ]);
        if (signal.aborted) return;
        const canvas = document.createElement('canvas');
        canvas.setAttribute('aria-hidden', 'true');
        slot.append(canvas);
        const created = await createDeviceScene({
          canvas, host, image, bytes, signal, opened: opened.current, onFailure: fail,
          onReady() {
            opened.current = true;
            setStage('ready');
          },
        });
        if (signal.aborted) return;
        device = created;
        device?.setActive(visible && !document.hidden);
      } catch {
        fail();
      }
    }

    function update() {
      // Below this width the original chat view is much easier to read.
      if (forced.matches || host.clientWidth < 312 || !host.clientHeight) {
        release();
        setStage('poster');
        return;
      }
      if (!current && !failed && near && !document.hidden) {
        current = new AbortController();
        setStage('loading');
        void prepare(current.signal);
      }
      device?.setActive(visible && !document.hidden);
    }

    const preload = new IntersectionObserver(([entry]) => {
      near = entry.isIntersecting;
      update();
    }, { rootMargin: '200px 0px' });
    const viewport = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      update();
    });
    const resize = new ResizeObserver(update);
    preload.observe(host);
    viewport.observe(host);
    resize.observe(host);
    forced.addEventListener('change', update);
    document.addEventListener('visibilitychange', update);
    return () => {
      preload.disconnect();
      viewport.disconnect();
      resize.disconnect();
      forced.removeEventListener('change', update);
      document.removeEventListener('visibilitychange', update);
      release();
      setStage('poster');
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
