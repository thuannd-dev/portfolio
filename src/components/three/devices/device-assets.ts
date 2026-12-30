import {
  CanvasTexture, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, SRGBColorSpace,
  type Material, type Object3D, type BufferGeometry,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { lidAngle, phoneOffset } from './device-motion';

function releaseMeshes(root: Object3D) {
  const materials = new Set<Material>();
  const geometries = new Set<BufferGeometry>();
  root.traverse(node => {
    if (!(node instanceof Mesh)) return;
    geometries.add(node.geometry);
    for (const material of [node.material].flat()) materials.add(material);
  });
  materials.forEach(material => material.dispose());
  geometries.forEach(geometry => geometry.dispose());
}

// The bundled GLB has no external buffers, images or runtime Draco decoder.
export async function loadLaptop(bytes: ArrayBuffer, image: HTMLImageElement) {
  const { scene } = await new GLTFLoader().parseAsync(bytes, '');
  const frame = scene.getObjectByName('Frame');
  const screen = frame?.getObjectByName('Screen');
  if (!(frame instanceof Mesh) || !(screen instanceof Mesh) || !screen.geometry.hasAttribute('uv')) {
    releaseMeshes(scene);
    throw new Error('Missing laptop hinge or screen');
  }

  // An img with srcset can have three different sizes (layout, density-
  // corrected and decoded). Keep the GPU allocation fixed across resizes.
  const panel = document.createElement('canvas');
  const ctx = panel.getContext('2d');
  if (!ctx || !image.naturalWidth || !image.naturalHeight) {
    releaseMeshes(scene);
    throw new Error('Screen texture unavailable');
  }
  screen.geometry.computeBoundingBox();
  const bounds = screen.geometry.boundingBox!;
  const aspect = (bounds.max.x - bounds.min.x) / (bounds.max.y - bounds.min.y);
  panel.width = 1024;
  panel.height = Math.round(panel.width / aspect);

  // The chassis material is shared in the source. Separate the keys and body.
  const shell = new MeshStandardMaterial({ color: 0x616671, metalness: 0.24, roughness: 0.48 });
  const keys = new MeshStandardMaterial({ color: 0x171921, roughness: 0.7 });
  const rim = new MeshStandardMaterial({ color: 0x20222a, roughness: 0.6 });
  const texture = new CanvasTexture(panel);
  texture.colorSpace = SRGBColorSpace;
  texture.flipY = false;
  const display = new MeshBasicMaterial({ map: texture, toneMapped: false });
  const replaced = new Set<Material>();
  scene.traverse(node => {
    if (!(node instanceof Mesh) || node.name === 'Logo') return;
    replaced.add(node.material);
    node.material = node === screen ? display : node === frame ? rim :
      node.name === 'Body' ? shell : keys;
  });
  replaced.forEach(material => material.dispose());

  const updateScreen = () => {
    if (!image.naturalWidth || !image.naturalHeight) return;
    const scale = Math.min(panel.width / image.naturalWidth, panel.height / image.naturalHeight);
    const w = image.naturalWidth * scale;
    const h = image.naturalHeight * scale;
    ctx.fillStyle = '#16181c';
    ctx.fillRect(0, 0, panel.width, panel.height);
    ctx.drawImage(image, (panel.width - w) / 2, (panel.height - h) / 2, w, h);
    texture.needsUpdate = true;
  };
  updateScreen();

  const hinge = frame.rotation.x;
  scene.position.y = -0.34;
  return {
    scene, updateScreen,
    pose(seconds: number, x: number, y: number) {
      const angle = lidAngle(seconds);
      frame.rotation.x = hinge + angle;
      scene.rotation.set(0.05 + x, -0.065 + y, 0);
      return angle !== 0;
    },
    dispose() {
      texture.dispose();
      releaseMeshes(scene);
    },
  };
}

function phonePanel(image: HTMLImageElement) {
  // Keep the entire header below the physical notch, including the wordmark.
  const panel = document.createElement('canvas');
  panel.width = 824;
  panel.height = 1780;
  const ctx = panel.getContext('2d');
  if (!ctx) throw new Error('Phone texture unavailable');
  ctx.fillStyle = '#0d0d0e';
  ctx.fillRect(0, 0, panel.width, panel.height);
  ctx.drawImage(image, 22, 70);
  return panel;
}

export async function loadPhones(bytes: ArrayBuffer, images: HTMLImageElement[]) {
  if (images.length !== 2 || images.some(image => image.naturalWidth !== 780 || image.naturalHeight !== 1688)) {
    throw new Error('Both mobile screenshots are required');
  }
  const panels = images.map(phonePanel);
  const { scene: product } = await new GLTFLoader().parseAsync(bytes, '');
  const screen = product.getObjectByName('Screen');
  const frame = product.getObjectByName('Frame');
  if (!(screen instanceof Mesh) || !screen.geometry.hasAttribute('uv') ||
      !(frame instanceof Mesh) || !(frame.material instanceof MeshStandardMaterial)) {
    releaseMeshes(product);
    throw new Error('Missing phone frame or screen');
  }
  frame.material.color.set(0x2d3139);
  frame.material.metalness = 0.28;
  frame.material.roughness = 0.46;
  // Clone before assigning screens. Geometry and the shell are shared within
  // this pair only. Each display owns a separate unlit sRGB texture.
  const lenses = product.clone(true);
  const originalDisplay = screen.material;
  const scene = new Group();
  scene.add(product, lenses);
  const textures = panels.map((panel, index) => {
    const texture = new CanvasTexture(panel);
    texture.flipY = false;
    texture.colorSpace = SRGBColorSpace;
    const display = (index === 0 ? product : lenses).getObjectByName('Screen') as Mesh;
    display.material = new MeshBasicMaterial({ map: texture, toneMapped: false });
    return texture;
  });
  originalDisplay.dispose();
  // Separate the silhouettes so neither screen covers the other.
  product.rotation.set(-0.035, 0.17, 0.073);
  lenses.rotation.set(-0.025, -0.14, -0.059);
  return {
    scene,
    pose(seconds: number, x: number, y: number) {
      const first = phoneOffset(seconds);
      const second = phoneOffset(seconds - 0.3);
      // Leave room for both devices in the frustum during the entrance.
      scene.scale.setScalar(1 + 0.32 * second);
      product.position.set(-1.27, 0.24 + first, 0);
      lenses.position.set(1.22, -0.21 + second, 0.3);
      scene.rotation.set(x, y, 0);
      return second !== 0;
    },
    dispose() {
      textures.forEach(texture => texture.dispose());
      releaseMeshes(scene);
    },
  };
}
