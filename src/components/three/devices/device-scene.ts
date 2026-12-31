import { AmbientLight, DirectionalLight, PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import { loadLaptop, loadPhones, type TextureFilterMode } from './device-assets';
import {
  DEVICE_CAMERA_FOV,
  fitDeviceBoundsToCamera,
  LAPTOP_CAMERA_Z,
  MAX_TILT_X,
  MAX_TILT_Y,
  PHONES_CAMERA_Z,
} from './device-framing';
import { clampElapsedSeconds, tiltAxis } from './device-motion';
import { createContactShadow } from './device-shadow';
import type { ContextSlotReservation } from './preview-policy';
import { previewRuntime } from './preview-runtime';

export type DeviceFailureReason = 'error' | 'context-lost';

interface DeviceOptions {
  canvas: HTMLCanvasElement;
  image: HTMLImageElement;
  screens?: HTMLImageElement[];
  bytes: ArrayBuffer;
  signal: AbortSignal;
  opened: boolean;
  filterMode?: TextureFilterMode;
  onSlotWaitChange?: (waiting: boolean) => void;
  onReady: () => void;
  onOpeningComplete: () => void;
  onFailure: (reason?: DeviceFailureReason) => void;
}

// The caller owns the signal. Install generation-scoped teardown immediately
// after acquiring WebGL2 (before any await) so aborting mid-parse cannot leak
// a live context or attach a stale scene.
export async function createDeviceScene({
  canvas,
  image,
  screens,
  bytes,
  signal,
  opened,
  filterMode = 'anisotropic-mipmap',
  onSlotWaitChange,
  onReady,
  onOpeningComplete,
  onFailure,
}: DeviceOptions) {
  signal.throwIfAborted();

  let acquiredContext: WebGL2RenderingContext | undefined;

  while (!signal.aborted) {
    let reservation: ContextSlotReservation | null = null;
    onSlotWaitChange?.(true);
    try {
      reservation = await previewRuntime.acquireContextSlot(signal);
    } finally {
      onSlotWaitChange?.(false);
    }

    if (!reservation || signal.aborted) {
      reservation?.release();
      return undefined;
    }

    // Cheap sync validation immediately before getContext (zero await in between).
    if (!reservation.isValid()) {
      reservation.release();
      continue;
    }

    let acquired: WebGL2RenderingContext | null;
    try {
      acquired = canvas.getContext('webgl2', { alpha: true, antialias: true });
    } catch (error) {
      reservation.release();
      throw error;
    }

    if (!acquired) {
      reservation.release();
      throw new Error('WebGL 2 unavailable');
    }

    if (!reservation.claim(acquired)) {
      const loseExt = !acquired.isContextLost()
        ? acquired.getExtension('WEBGL_lose_context')
        : null;
      if (loseExt) loseExt.loseContext();
      previewRuntime.abandonContext(acquired, Boolean(loseExt), reservation);
      if (signal.aborted) return undefined;
      continue;
    }

    acquiredContext = acquired;
    break;
  }

  if (!acquiredContext || signal.aborted) return undefined;
  const context: WebGL2RenderingContext = acquiredContext;

  let disposed = false;
  let raf = 0;
  let lastTime = 0;
  let renderer: WebGLRenderer | undefined;
  let device: Awaited<ReturnType<typeof loadPhones | typeof loadLaptop>> | undefined;
  let contactShadow: ReturnType<typeof createContactShadow> | undefined;
  let observer: ResizeObserver | undefined;

  function stop() {
    cancelAnimationFrame(raf);
    raf = 0;
    lastTime = 0;
  }

  function handleContextLost() {
    if (disposed || signal.aborted) return;
    disposeOnce();
    onFailure('context-lost');
  }

  function disposeOnce() {
    if (disposed) return;
    disposed = true;
    stop();
    observer?.disconnect();
    observer = undefined;
    canvas.removeEventListener('webglcontextlost', handleContextLost);
    // Dispose managed GPU resources before disposing the renderer.
    contactShadow?.dispose();
    contactShadow = undefined;
    device?.dispose();
    device = undefined;
    renderer?.dispose();
    renderer = undefined;
    const loseExt = !context.isContextLost() ? context.getExtension('WEBGL_lose_context') : null;
    if (loseExt) loseExt.loseContext();
    previewRuntime.releaseContext(context, Boolean(loseExt));
  }

  // Attach teardown immediately before creating renderer or awaiting model parse.
  signal.addEventListener('abort', disposeOnce, { once: true });
  canvas.addEventListener('webglcontextlost', handleContextLost);

  try {
    renderer = new WebGLRenderer({ canvas, context, alpha: true, antialias: true });
  } catch (error) {
    disposeOnce();
    throw error;
  }

  const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();
  let loaded: Awaited<ReturnType<typeof loadPhones | typeof loadLaptop>>;
  try {
    loaded = screens
      ? await loadPhones(bytes, screens, maxAnisotropy, filterMode)
      : await loadLaptop(bytes, image, maxAnisotropy, filterMode);
  } catch (error) {
    disposeOnce();
    throw error;
  }

  if (disposed || signal.aborted) {
    loaded.dispose();
    disposeOnce();
    return undefined;
  }
  device = loaded;

  const fine = window.matchMedia('(hover: hover) and (pointer: fine)');
  const coarse = window.matchMedia('(pointer: coarse)');
  try {
    contactShadow = createContactShadow({
      size: coarse.matches ? 256 : 512,
      kind: screens ? 'phones' : 'laptop',
    });
  } catch (error) {
    disposeOnce();
    throw error;
  }

  const scene = new Scene();
  const camera = new PerspectiveCamera(DEVICE_CAMERA_FOV, 1, 0.1, 100);
  camera.position.z = screens ? PHONES_CAMERA_Z : LAPTOP_CAMERA_Z;

  // 3-point studio lighting so Space Black / Graphite hardware separates crisply
  // on both Obsidian Dark (#0d0f0c) and Light (#faf9f5) backgrounds.
  const ambient = new AmbientLight(0xffffff, 1.25);
  const key = new DirectionalLight(0xffffff, 1.25);
  key.position.set(0.5, 0.3, 0.866);
  const fill = new DirectionalLight(0xffffff, 0.85);
  fill.position.set(-6, 2, 2);
  const rim = new DirectionalLight(0xeef5ff, 0.45);
  rim.position.set(4, 4, -4);
  scene.add(device.scene, contactShadow.group, ambient, key, fill, rim);

  let active = false;
  let presented = false;
  let revealed = opened;
  let openingCompleted = opened;
  let openingTime = opened ? 2 : 0;
  let targetX = 0;
  let targetY = 0;
  const tiltX = tiltAxis();
  const tiltY = tiltAxis();

  let width = Math.round(canvas.clientWidth);
  let height = Math.round(canvas.clientHeight);
  let renderedWidth = 0;
  let renderedHeight = 0;
  let lastDpr = 0;
  let needsSize = true;
  let needsTexture = false;

  function schedule() {
    if (active && !raf && !disposed && !signal.aborted) raf = requestAnimationFrame(draw);
  }

  function draw(time: number) {
    raf = 0;
    if (!active || disposed || signal.aborted || !width || !height || !renderer || !device || !contactShadow) {
      return;
    }
    const elapsed = clampElapsedSeconds(time, lastTime);
    lastTime = lastTime ? Math.max(lastTime, time) : time;

    const advancing = revealed && !openingCompleted;
    if (advancing) openingTime += elapsed;
    const x = tiltX(targetX, elapsed);
    const y = tiltY(targetY, elapsed);
    const moving = device.pose(openingTime, x, y);
    if (advancing && !moving) {
      openingCompleted = true;
      onOpeningComplete();
    }

    try {
      const targetDpr = Math.min(window.devicePixelRatio, coarse.matches ? 1.25 : 2);
      if (needsSize || width !== renderedWidth || height !== renderedHeight || targetDpr !== lastDpr) {
        camera.aspect = width / height;
        camera.zoom = fitDeviceBoundsToCamera({
          points: device.envelope,
          fovDeg: DEVICE_CAMERA_FOV,
          aspect: camera.aspect,
          cameraZ: camera.position.z,
          margin: 0.05,
        });
        camera.updateProjectionMatrix();
        renderer.setDrawingBufferSize(width, height, targetDpr);
        renderedWidth = width;
        renderedHeight = height;
        lastDpr = targetDpr;
        needsSize = false;
      }
      if (needsTexture && 'updateScreen' in device) {
        device.updateScreen();
        needsTexture = false;
      }
      contactShadow.render(
        renderer,
        scene,
        `${openingTime.toFixed(4)}|${x.toFixed(4)}|${y.toFixed(4)}`
      );
      renderer.render(scene, camera);
      const gl = renderer.getContext();
      if (gl.isContextLost()) {
        disposeOnce();
        onFailure('context-lost');
        return;
      }
      if (!presented && gl.getError() !== gl.NO_ERROR) {
        disposeOnce();
        onFailure('error');
        return;
      }
    } catch {
      disposeOnce();
      onFailure('error');
      return;
    }

    if (!presented) {
      presented = true;
      onReady();
    }
    const needsNextFrame = (advancing && moving) || x !== targetX || y !== targetY;
    if (needsNextFrame) schedule();
    else lastTime = 0;
  }

  function resize() {
    needsSize = true;
    schedule();
  }
  function handleWindowResize() {
    const nextWidth = Math.round(canvas.clientWidth);
    const nextHeight = Math.round(canvas.clientHeight);
    const targetDpr = Math.min(window.devicePixelRatio, coarse.matches ? 1.25 : 2);
    if (
      nextWidth === renderedWidth &&
      nextHeight === renderedHeight &&
      targetDpr === lastDpr &&
      !needsSize
    ) {
      return;
    }
    width = nextWidth;
    height = nextHeight;
    resize();
  }
  observer = new ResizeObserver(([entry]) => {
    const nextWidth = Math.round(entry.contentRect.width);
    const nextHeight = Math.round(entry.contentRect.height);
    if (
      nextWidth === width &&
      nextHeight === height &&
      nextWidth === renderedWidth &&
      nextHeight === renderedHeight
    ) {
      return;
    }
    width = nextWidth;
    height = nextHeight;
    resize();
  });
  observer.observe(canvas);
  window.addEventListener('resize', handleWindowResize, { signal });
  coarse.addEventListener('change', handleWindowResize, { signal });

  if (!screens) {
    image.addEventListener(
      'load',
      () => {
        needsTexture = true;
        schedule();
      },
      { signal }
    );
  }

  function resetPointer() {
    targetX = targetY = 0;
    schedule();
  }
  fine.addEventListener('change', resetPointer, { signal });
  window.addEventListener(
    'pointermove',
    (event) => {
      if (!active || !fine.matches || event.pointerType !== 'mouse') return;
      const vw = window.innerWidth || 1;
      const vh = window.innerHeight || 1;
      const clamp = (n: number) => Math.max(-1, Math.min(1, n * 2 - 1));
      targetY = clamp(event.clientX / vw) * MAX_TILT_Y;
      targetX = clamp(event.clientY / vh) * MAX_TILT_X;
      schedule();
    },
    { signal, passive: true }
  );
  document.addEventListener('mouseleave', resetPointer, { signal });
  window.addEventListener('blur', resetPointer, { signal });

  return {
    setActive(visible: boolean) {
      if (active === visible || disposed) return;
      active = visible;
      if (active) {
        const nextWidth = Math.round(canvas.clientWidth);
        const nextHeight = Math.round(canvas.clientHeight);
        if (nextWidth > 0 && nextHeight > 0 && (nextWidth !== width || nextHeight !== height)) {
          width = nextWidth;
          height = nextHeight;
          needsSize = true;
        }
        schedule();
      } else {
        stop();
        resetPointer();
      }
    },
    setRevealed(next: boolean) {
      if (!next || revealed || disposed) return;
      revealed = true;
      if (active && !openingCompleted) schedule();
    },
  };
}
