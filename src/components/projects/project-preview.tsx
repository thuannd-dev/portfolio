'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { TiltFrame } from '@/components/ui/tilt-frame';
import { useMotionPreference } from '@/hooks/use-motion-preference';
import type { DevicePreview, Preview } from '@/data/project-previews';
import { ScorecardPreview } from './scorecard-preview';
import type { createDeviceScene } from '@/components/three/devices/device-scene';
import { modelCache, registerPreview } from '@/components/three/devices/device-resources';
import styles from './project-preview.module.css';

interface Props {
  config: Preview;
  label: string;
  children: ReactNode;
}

export function ProjectPreview({ config, label, children }: Props) {
  if (config.kind === 'scorecard') return <ScorecardPreview label={label}>{children}</ScorecardPreview>;
  const poster = <TiltFrame chromeLabel={label}>{children}</TiltFrame>;
  return config.kind === 'static' ? poster : (
    <DeviceStage key={config.model} config={config} label={label}>{poster}</DeviceStage>
  );
}

const MIN_PHONES_STAGE_HEIGHT = 275;
const MIN_LAPTOP_STAGE_WIDTH = 312;

type Stage = 'poster' | 'loading' | 'ready' | 'failed';
type Device = Awaited<ReturnType<typeof createDeviceScene>>;

function DeviceStage({ config, label, children }: Props & { config: DevicePreview }) {
  const { model } = config;
  const root = useRef<HTMLDivElement>(null);
  const mount = useRef<HTMLDivElement>(null);
  const opened = useRef(false);
  const failed = useRef(false);
  const screenFiles = useRef<Blob[] | undefined>(undefined);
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
    let pendingFrame = 0;

    // Each controller is a unique generation, including StrictMode remounts.
    const requestSlot = registerPreview(granted => {
      if (granted) {
        current = new AbortController();
        const { signal } = current;
        // Intersection callbacks for adjacent projects can change priority
        // more than once in a single frame. Only start the winning requests.
        pendingFrame = requestAnimationFrame(() => {
          pendingFrame = 0;
          if (signal.aborted) return;
          setStage('loading');
          void prepare(signal);
        });
      } else {
        cancelAnimationFrame(pendingFrame);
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
        const [{ createDeviceScene }, bytes, captures] = await Promise.all([
          import('@/components/three/devices/device-scene'),
          modelCache.read(model, signal),
          config.kind === 'phones' ? Promise.all(config.screens.map(async (url, i) => {
            let file = screenFiles.current?.[i];
            if (!file) {
              const response = await fetch(url, { signal });
              if (!response.ok) throw new Error('Phone screen unavailable');
              file = await response.blob();
            }
            const src = URL.createObjectURL(file);
            try {
              const screen = new Image();
              screen.src = src;
              await screen.decode();
              return { screen, file };
            } finally {
              URL.revokeObjectURL(src);
            }
          })) : undefined,
          config.kind === 'laptop' ? image.decode() : undefined,
        ]);
        if (signal.aborted) return;
        const canvas = document.createElement('canvas');
        canvas.setAttribute('aria-hidden', 'true');
        slot.append(canvas);
        const created = await createDeviceScene({
          canvas, host, image, screens: captures?.map(item => item.screen),
          bytes: bytes.slice(0), signal, opened: opened.current, onFailure: fail,
          onReady() {
            if (signal.aborted) return;
            // Retain at most the two compressed files, never GPU resources.
            screenFiles.current = captures?.map(item => item.file);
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
      // Keep the larger storefront poster when the phone stage is too short
      // to display both angled screens clearly (below 275 CSS pixels).
      const fits =
        config.kind === 'phones'
          ? slot.clientHeight >= MIN_PHONES_STAGE_HEIGHT
          : host.clientWidth >= MIN_LAPTOP_STAGE_WIDTH;
      const eligible = near && !away && !document.hidden && !forced.matches &&
        !motion.matches && !network?.saveData && fits && host.clientHeight > 0;
      requestSlot(eligible, eligible && visible);
      device?.setActive(eligible && visible);
    }

    const preload = new IntersectionObserver(entries => {
      near = entries[entries.length - 1].isIntersecting;
      update();
    }, { rootMargin: config.kind === 'phones' ? '0px' : '200px 0px' });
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
    resize.observe(slot);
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
  }, [config, model, reduced]);

  return (
    <div ref={root} className={styles.preview} data-device={config.kind} data-preview-state={reduced ? 'poster' : stage}>
      <div className={styles.poster}>{children}</div>
      <div className={styles.device} aria-hidden="true">
        <div className={styles.surface} ref={mount} />
        <span className={styles.caption}>{label}</span>
      </div>
    </div>
  );
}
