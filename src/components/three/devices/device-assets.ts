import {
  CanvasTexture, Mesh, MeshBasicMaterial, MeshStandardMaterial, SRGBColorSpace,
  type Material, type Object3D, type BufferGeometry,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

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

  return {
    scene, frame, updateScreen,
    dispose() {
      texture.dispose();
      releaseMeshes(scene);
    },
  };
}
