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

interface DeviceOptions {
  canvas: HTMLCanvasElement;
  image: HTMLImageElement;
  screens?: HTMLImageElement[];
  bytes: ArrayBuffer;
  signal: AbortSignal;
  opened: boolean;
  filterMode?: TextureFilterMode;
  onReady: () => void;
  onOpeningComplete: () => void;
  onFailure: () => void;
}

// The caller owns the signal. Install teardown immediately after each
// acquisition so even a partial renderer setup can be rolled back cleanly.
export async function createDeviceScene({
  canvas,
  image,
  screens,
  bytes,
  signal,
  opened,
  filterMode = 'anisotropic-mipmap',
  onReady,
  onOpeningComplete,
  onFailure,
}: DeviceOptions) {
  signal.throwIfAborted();

  const context = canvas.getContext('webgl2', { alpha: true, antialias: true });
  if (!context) throw new Error('WebGL 2 unavailable');
  const releaseContext = () => {
    if (!context.isContextLost()) context.getExtension('WEBGL_lose_context')?.loseContext();
  };
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ canvas, context, alpha: true, antialias: true });
  } catch (error) {
    releaseContext();
    throw error;
  }

  let raf = 0;
  let lastTime = 0;
  function stop() {
    cancelAnimationFrame(raf);
    raf = 0;
    lastTime = 0;
  }

  const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();
  let device: Awaited<ReturnType<typeof loadPhones | typeof loadLaptop>>;
  try {
    device = screens
      ? await loadPhones(bytes, screens, maxAnisotropy, filterMode)
      : await loadLaptop(bytes, image, maxAnisotropy, filterMode);
  } catch (error) {
    renderer.dispose();
    releaseContext();
    throw error;
  }

  if (signal.aborted) {
    device.dispose();
    renderer.dispose();
    releaseContext();
    return;
  }

  const fine = window.matchMedia('(hover: hover) and (pointer: fine)');
  const coarse = window.matchMedia('(pointer: coarse)');
  const contactShadow = createContactShadow({
    size: coarse.matches ? 256 : 512,
    kind: screens ? 'phones' : 'laptop',
  });

  signal.addEventListener(
    'abort',
    () => {
      stop();
      contactShadow.dispose();
      device.dispose();
      renderer.dispose();
      releaseContext();
    },
    { once: true }
  );
  canvas.addEventListener('webglcontextlost', onFailure, { signal });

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

  let width = canvas.clientWidth;
  let height = canvas.clientHeight;
  let needsSize = true;
  let needsTexture = false;

  function schedule() {
    if (active && !raf && !signal.aborted) raf = requestAnimationFrame(draw);
  }

  function draw(time: number) {
    raf = 0;
    if (!active || signal.aborted || !width || !height) return;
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
      if (needsSize) {
        camera.aspect = width / height;
        camera.zoom = fitDeviceBoundsToCamera({
          points: device.envelope,
          fovDeg: DEVICE_CAMERA_FOV,
          aspect: camera.aspect,
          cameraZ: camera.position.z,
          margin: 0.05,
        });
        camera.updateProjectionMatrix();
        renderer.setDrawingBufferSize(
          width,
          height,
          Math.min(window.devicePixelRatio, coarse.matches ? 1.25 : 2)
        );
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
      if (gl.isContextLost() || (!presented && gl.getError() !== gl.NO_ERROR)) return onFailure();
    } catch {
      onFailure();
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
  const observer = new ResizeObserver(([entry]) => {
    width = Math.round(entry.contentRect.width);
    height = Math.round(entry.contentRect.height);
    resize();
  });
  observer.observe(canvas);
  signal.addEventListener('abort', () => observer.disconnect(), { once: true });
  window.addEventListener('resize', resize, { signal });
  coarse.addEventListener('change', resize, { signal });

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
      if (active === visible) return;
      active = visible;
      if (active) schedule();
      else {
        stop();
        resetPointer();
      }
    },
    setRevealed(next: boolean) {
      if (!next || revealed) return;
      revealed = true;
      if (active && !openingCompleted) schedule();
    },
  };
}
