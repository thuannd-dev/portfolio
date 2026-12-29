import { AmbientLight, DirectionalLight, PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import { loadLaptop } from './device-assets';
import { lidAngle, tiltAxis } from './device-motion';

interface DeviceOptions {
  canvas: HTMLCanvasElement;
  host: HTMLElement;
  image: HTMLImageElement;
  bytes: ArrayBuffer;
  signal: AbortSignal;
  opened: boolean;
  onReady: () => void;
  onFailure: () => void;
}

// The caller owns the signal. Install teardown immediately after each
// acquisition so even a partial renderer setup can be rolled back.
export async function createDeviceScene({
  canvas, host, image, bytes, signal, opened, onReady, onFailure,
}: DeviceOptions) {
  signal.throwIfAborted();
  const laptop = await loadLaptop(bytes, image);
  if (signal.aborted) {
    laptop.dispose();
    return;
  }
  let raf = 0;
  let lastTime = 0;
  let active = false;
  let presented = false;
  let openingTime = opened ? 1.25 : 0;
  let targetX = 0;
  let targetY = 0;
  const tiltX = tiltAxis();
  const tiltY = tiltAxis();

  function stop() {
    cancelAnimationFrame(raf);
    raf = 0;
    lastTime = 0;
  }

  signal.addEventListener('abort', () => {
    stop();
    laptop.dispose();
  }, { once: true });
  const context = canvas.getContext('webgl2', { alpha: true, antialias: true });
  if (!context) throw new Error('WebGL 2 unavailable');
  const releaseContext = () => {
    if (!context.isContextLost()) context.getExtension('WEBGL_lose_context')?.loseContext();
  };
  const renderer = newRenderer();
  function newRenderer() {
    try {
      return new WebGLRenderer({ canvas, context: context!, alpha: true, antialias: true });
    } catch (error) {
      releaseContext();
      throw error;
    }
  }
  signal.addEventListener('abort', () => {
    renderer.dispose();
    releaseContext();
  }, { once: true });
  canvas.addEventListener('webglcontextlost', onFailure, { signal });

  const scene = new Scene();
  const camera = new PerspectiveCamera(36, 1, 0.1, 100);
  camera.position.z = 11;
  const key = new DirectionalLight(0xffffff, 1.1);
  key.position.set(0.5, 0, 0.866);
  const fill = new DirectionalLight(0xffffff, 0.8);
  fill.position.set(-6, 2, 2);
  scene.add(laptop.scene, new AmbientLight(0xffffff, 1.2), key, fill);
  const hinge = laptop.frame.rotation.x;
  laptop.scene.position.y = -0.34;

  const fine = window.matchMedia('(hover: hover) and (pointer: fine)');
  const coarse = window.matchMedia('(pointer: coarse)');
  let bounds: DOMRect | undefined;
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
    const elapsed = lastTime ? (time - lastTime) / 1000 : 0;
    lastTime = time;
    openingTime += elapsed;
    const angle = lidAngle(openingTime);
    const x = tiltX(targetX, elapsed);
    const y = tiltY(targetY, elapsed);
    laptop.frame.rotation.x = hinge + angle;
    laptop.scene.rotation.set(0.05 + x, -0.065 + y, 0);
    try {
      if (needsSize) {
        camera.aspect = width / height;
        camera.zoom = Math.min(2.1, camera.aspect * 1.29);
        camera.updateProjectionMatrix();
        renderer.setDrawingBufferSize(width, height, Math.min(window.devicePixelRatio, coarse.matches ? 1.25 : 1.5));
        needsSize = false;
      }
      if (needsTexture) {
        laptop.updateScreen();
        needsTexture = false;
      }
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
    if (angle || x !== targetX || y !== targetY) schedule();
    else lastTime = 0;
  }

  function invalidateBounds() {
    bounds = undefined;
  }
  function resize() {
    invalidateBounds();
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
  window.addEventListener('scroll', invalidateBounds, { signal, passive: true, capture: true });
  coarse.addEventListener('change', resize, { signal });

  image.addEventListener('load', () => {
    needsTexture = true;
    schedule();
  }, { signal });
  // Palette and shadow live in CSS. The sRGB screen and hardware materials
  // are theme-independent and never need a new context on a theme change.
  function resetPointer() {
    invalidateBounds();
    targetX = targetY = 0;
    schedule();
  }
  fine.addEventListener('change', resetPointer, { signal });
  host.addEventListener('pointermove', event => {
    if (!active || !fine.matches || event.pointerType !== 'mouse') return;
    bounds ??= host.getBoundingClientRect();
    const clamp = (n: number) => Math.max(-1, Math.min(1, n * 2 - 1));
    targetX = clamp((event.clientY - bounds.top) / bounds.height) * 0.0225;
    targetY = clamp((event.clientX - bounds.left) / bounds.width) * 0.08;
    schedule();
  }, { signal, passive: true });
  host.addEventListener('pointerleave', resetPointer, { signal });
  host.addEventListener('pointercancel', resetPointer, { signal });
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
  };
}
