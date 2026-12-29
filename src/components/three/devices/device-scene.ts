import { AmbientLight, DirectionalLight, PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import { loadLaptop } from './device-assets';
import { approach, lidAngle } from './device-motion';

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
  let active = false;
  let presented = false;
  let openingTime = opened ? 1.25 : 0;
  let lastTime = 0;
  let targetX = 0;
  let targetY = 0;
  let x = 0;
  let y = 0;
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
  canvas.addEventListener('webglcontextlost', onFailure, { signal });
  const renderer = new WebGLRenderer({ canvas, context, alpha: true, antialias: true });
  signal.addEventListener('abort', () => renderer.dispose(), { once: true });
  const scene = new Scene();
  const camera = new PerspectiveCamera(36, 1, 0.1, 100);
  // A longer lens gives the screen more space relative to the keyboard.
  camera.position.z = 11;
  const key = new DirectionalLight(0xffffff, 1.1);
  key.position.set(0.5, 0, 0.866);
  const fill = new DirectionalLight(0xffffff, 0.8);
  fill.position.set(-6, 2, 2);
  scene.add(laptop.scene, new AmbientLight(0xffffff, 1.2), key, fill);
  const hinge = laptop.frame.rotation.x;
  laptop.scene.position.y = -0.34;

  function schedule() {
    if (active && !raf && !signal.aborted) raf = requestAnimationFrame(draw);
  }

  function draw(time: number) {
    raf = 0;
    if (!active || signal.aborted) return;
    const elapsed = lastTime ? (time - lastTime) / 1000 : 0;
    lastTime = time;
    openingTime += elapsed;
    const angle = lidAngle(openingTime);
    x = approach(x, targetX, elapsed);
    y = approach(y, targetY, elapsed);
    laptop.frame.rotation.x = hinge + angle;
    laptop.scene.rotation.set(0.05 + x, -0.065 + y, 0);
    try {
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

  function resize() {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height) return;
    camera.aspect = width / height;
    camera.zoom = Math.min(2.1, camera.aspect * 1.29);
    camera.updateProjectionMatrix();
    renderer.setDrawingBufferSize(width, height, Math.min(window.devicePixelRatio, 1.5));
    schedule();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  signal.addEventListener('abort', () => observer.disconnect(), { once: true });
  resize();

  image.addEventListener('load', () => {
    laptop.updateScreen();
    schedule();
  }, { signal });
  host.addEventListener('pointermove', event => {
    if (!active || event.pointerType !== 'mouse') return;
    const rect = host.getBoundingClientRect();
    targetX = ((event.clientY - rect.top) / rect.height - 0.5) * 0.045;
    targetY = ((event.clientX - rect.left) / rect.width - 0.5) * 0.16;
    schedule();
  }, { signal });
  host.addEventListener('pointerleave', () => {
    targetX = targetY = 0;
    schedule();
  }, { signal });
  return {
    setActive(visible: boolean) {
      active = visible;
      if (active) schedule();
      else stop();
    },
  };
}
