'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { TiltFrame } from '@/components/ui/tilt-frame';
import { useMotionPreference } from '@/hooks/use-motion-preference';
import type { DevicePreview, Preview } from '@/data/project-previews';
import { ProjectBackdropSvg } from './project-backdrop-svg';
import { ScorecardPreview } from './scorecard-preview';
import type { createDeviceScene } from '@/components/three/devices/device-scene';
import { modelCache, registerPreview } from '@/components/three/devices/device-resources';
import styles from './project-preview.module.css';

interface Props {
  config: Preview;
  label: string;
  indexText?: string;
  alternate?: boolean;
  children: ReactNode;
}

export function ProjectPreview({
  config,
  label,
  indexText = '01',
  alternate = false,
  children,
}: Props) {
  if (config.kind === 'scorecard') {
    return (
      <ScorecardPreview label={label} indexText={indexText}>
        {children}
      </ScorecardPreview>
    );
  }
  const poster = <TiltFrame chromeLabel={label}>{children}</TiltFrame>;
  return config.kind === 'static' ? (
    poster
  ) : (
    <DeviceStage
      key={config.model}
      config={config}
      label={label}
      indexText={indexText}
      alternate={alternate}
    >
      {poster}
    </DeviceStage>
  );
}

const MIN_LAPTOP_STAGE_WIDTH = 312;
const MIN_PHONES_STAGE_WIDTH = 312;
const LOAD_TIMEOUT_MS = 12_000;

type Stage = 'poster' | 'loading' | 'ready' | 'failed';
type Device = Awaited<ReturnType<typeof createDeviceScene>>;

function DeviceStage({
  config,
  indexText = '01',
  alternate = false,
  children,
}: Props & { config: DevicePreview }) {
  const { model } = config;
  const root = useRef<HTMLDivElement>(null);
  const mount = useRef<HTMLDivElement>(null);
  const opened = useRef(false);
  const failed = useRef(false);
  const screenFiles = useRef<Blob[] | undefined>(undefined);
  const reduced = useMotionPreference();
  const [stage, setStage] = useState<Stage>('poster');
  const [inView, setInView] = useState(false);
  const [revealed, setRevealed] = useState(false);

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
    let reachedReveal = false;
    let pendingFrame = 0;

    // Each controller is a unique generation, including StrictMode remounts.
    const requestSlot = registerPreview((granted) => {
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
      // import() and decode() cannot be cancelled. Revoke this generation directly
      // so a stalled promise cannot retain a slot or mount a late canvas.
      const timeoutId = window.setTimeout(fail, LOAD_TIMEOUT_MS);
      const clearDeadline = () => window.clearTimeout(timeoutId);
      signal.addEventListener('abort', clearDeadline, { once: true });
      try {
        const [{ createDeviceScene }, bytes, captures] = await Promise.all([
          import('@/components/three/devices/device-scene'),
          modelCache.read(model, signal),
          config.kind === 'phones'
            ? Promise.all(
                config.screens.map(async (url, i) => {
                  let file = screenFiles.current?.[i];
                  if (!file) {
                    const response = await fetch(url, { signal });
                    if (!response.ok) throw new Error('Phone screen unavailable');
                    file = await response.blob();
                  }
                  signal.throwIfAborted();
                  const src = URL.createObjectURL(file);
                  const revoke = () => URL.revokeObjectURL(src);
                  signal.addEventListener('abort', revoke, { once: true });
                  try {
                    const screen = new Image();
                    screen.src = src;
                    await screen.decode();
                    return { screen, file };
                  } finally {
                    signal.removeEventListener('abort', revoke);
                    if (!signal.aborted) revoke();
                  }
                })
              )
            : undefined,
          config.kind === 'laptop' ? image.decode() : undefined,
        ]);
        if (signal.aborted) return;
        const canvas = document.createElement('canvas');
        canvas.setAttribute('aria-hidden', 'true');
        slot.append(canvas);
        const created = await createDeviceScene({
          canvas,
          image,
          screens: captures?.map((item) => item.screen),
          bytes: bytes.slice(0),
          signal,
          opened: opened.current,
          onFailure: fail,
          onReady() {
            if (signal.aborted) return;
            // Retain at most the two compressed files, never GPU resources.
            screenFiles.current = captures?.map((item) => item.file);
            modelCache.remember(model, bytes);
            setStage('ready');
          },
          onOpeningComplete() {
            if (signal.aborted) return;
            opened.current = true;
          },
        });
        if (signal.aborted) return;
        device = created;
        if (reachedReveal) device?.setRevealed(true);
        update();
      } catch {
        fail();
      } finally {
        clearDeadline();
        signal.removeEventListener('abort', clearDeadline);
      }
    }

    function update() {
      if (lifetime.signal.aborted || failed.current) return;
      const minWidth = config.kind === 'phones' ? MIN_PHONES_STAGE_WIDTH : MIN_LAPTOP_STAGE_WIDTH;
      const rect = host.getBoundingClientRect();
      const fits = rect.width >= minWidth;
      const eligible =
        near &&
        !away &&
        !document.hidden &&
        !forced.matches &&
        !motion.matches &&
        !network?.saveData &&
        fits &&
        rect.height > 0;
      requestSlot(eligible, eligible && visible);
      device?.setActive(eligible && visible);
      if (eligible && reachedReveal) device?.setRevealed(true);
    }

    const preload = new IntersectionObserver(
      (entries) => {
        near = entries[entries.length - 1].isIntersecting;
        update();
      },
      {
        rootMargin: config.kind === 'phones' ? '0px' : '200px 0px',
        threshold: config.kind === 'phones' ? 0.05 : 0,
      }
    );
    const viewport = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1];
        visible = entry.isIntersecting && entry.intersectionRatio > 0;
        if (!lifetime.signal.aborted) setInView(visible);
        update();
      },
      { threshold: [0, 0.001] }
    );
    const revealObserver = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1];
        const shortViewport = entry.boundingClientRect.height > window.innerHeight * 0.8;
        const threshold = shortViewport ? 0.1 : 0.25;
        if (entry.isIntersecting && entry.intersectionRatio >= threshold) {
          reachedReveal = true;
          if (!lifetime.signal.aborted) setRevealed(true);
          device?.setRevealed(true);
          update();
        }
      },
      { threshold: [0, 0.1, 0.25] }
    );
    function observePosition() {
      // A restored document may have different scroll offsets and media.
      preload.disconnect();
      viewport.disconnect();
      revealObserver.disconnect();
      near = visible = false;
      preload.observe(host);
      viewport.observe(host);
      revealObserver.observe(host);
    }
    const resize = new ResizeObserver(update);
    observePosition();
    resize.observe(host);
    resize.observe(slot);
    forced.addEventListener('change', update, options);
    motion.addEventListener('change', update, options);
    network?.addEventListener?.('change', update, options);
    document.addEventListener('visibilitychange', update, options);
    window.addEventListener(
      'pagehide',
      () => {
        away = true;
        update();
      },
      options
    );
    window.addEventListener(
      'pageshow',
      (event) => {
        if (!away && !event.persisted) return;
        away = false;
        observePosition();
        update();
      },
      options
    );
    return () => {
      lifetime.abort();
      preload.disconnect();
      viewport.disconnect();
      revealObserver.disconnect();
      resize.disconnect();
      requestSlot(false, false);
      setStage(failed.current ? 'failed' : 'poster');
    };
  }, [config, model, reduced]);

  const effectiveStage: Stage = reduced ? 'poster' : stage;

  return (
    <div
      ref={root}
      className={styles.preview}
      data-device={config.kind}
      data-alternate={alternate ? 'true' : 'false'}
      data-preview-state={effectiveStage}
      data-in-view={inView ? 'true' : 'false'}
    >
      <ProjectBackdropSvg
        indexText={indexText}
        device={config.kind}
        visible={effectiveStage === 'ready' && revealed}
      />
      <div className={styles.poster}>{children}</div>
      <div className={styles.device} aria-hidden="true">
        <div className={styles.surface} ref={mount} />
      </div>
      <div className={styles.loader} aria-hidden="true">
        <span className={styles.loaderPill}>
          <span className={styles.loaderDot} />
          <span className={styles.loaderDot} />
          <span className={styles.loaderDot} />
        </span>
      </div>
    </div>
  );
}
