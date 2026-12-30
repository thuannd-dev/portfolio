import {
  CanvasTexture,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  SRGBColorSpace,
  type BufferGeometry,
  type Material,
  type Object3D,
  type Texture,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  LAPTOP_REST_ROTATION,
  LAPTOP_REST_Y,
  PHONE_LAYOUT,
  sampleObjectEnvelope,
} from './device-framing';
import { lidAngle, phoneOffset } from './device-motion';

export type TextureFilterMode = 'anisotropic-mipmap' | 'linear-no-mipmap';

function configureScreenTexture(
  texture: Texture,
  maxAnisotropy: number,
  mode: TextureFilterMode = 'anisotropic-mipmap'
) {
  texture.colorSpace = SRGBColorSpace;
  texture.flipY = false;
  texture.magFilter = LinearFilter;
  if (mode === 'anisotropic-mipmap') {
    // Three.js WebGLTextures.js only applies anisotropy when using a mipmap minFilter.
    texture.generateMipmaps = true;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.anisotropy = Math.max(1, Math.min(maxAnisotropy, 8));
  } else {
    texture.generateMipmaps = false;
    texture.minFilter = LinearFilter;
    texture.anisotropy = 1;
  }
}

function releaseMeshes(root: Object3D) {
  const materials = new Set<Material>();
  const geometries = new Set<BufferGeometry>();
  root.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    geometries.add(node.geometry);
    for (const material of [node.material].flat()) materials.add(material);
  });
  materials.forEach((material) => material.dispose());
  geometries.forEach((geometry) => geometry.dispose());
}

// The bundled GLB has no external buffers, images or runtime Draco decoder.
export async function loadLaptop(
  bytes: ArrayBuffer,
  image: HTMLImageElement,
  maxAnisotropy = 1,
  filterMode: TextureFilterMode = 'anisotropic-mipmap'
) {
  const { scene } = await new GLTFLoader().parseAsync(bytes, '');
  const frame = scene.getObjectByName('Frame');
  const screen = frame?.getObjectByName('Screen');
  if (!(frame instanceof Mesh) || !(screen instanceof Mesh) || !screen.geometry.hasAttribute('uv')) {
    releaseMeshes(scene);
    throw new Error('Missing laptop hinge or screen');
  }

  // Keep 1:1 1024px canvas width matching our 1024px P0 source assets
  // (avoids upscaling blur and saves >2x uncompressed GPU texture memory).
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

  // Space Black / Graphite anodized finish harmonized with Obsidian & Light themes.
  const shell = new MeshStandardMaterial({ color: 0x23262d, metalness: 0.34, roughness: 0.42 });
  const rim = new MeshStandardMaterial({ color: 0x17191f, metalness: 0.2, roughness: 0.55 });
  const keys = new MeshStandardMaterial({ color: 0x111318, roughness: 0.72 });
  const texture = new CanvasTexture(panel);
  configureScreenTexture(texture, maxAnisotropy, filterMode);
  const display = new MeshBasicMaterial({ map: texture, toneMapped: false });
  const replaced = new Set<Material>();
  scene.traverse((node) => {
    if (!(node instanceof Mesh) || node.name === 'Logo') return;
    replaced.add(node.material);
    node.material =
      node === screen ? display : node === frame ? rim : node.name === 'Body' ? shell : keys;
  });
  replaced.forEach((material) => material.dispose());

  const updateScreen = () => {
    if (!image.naturalWidth || !image.naturalHeight) return;
    const scale = Math.min(panel.width / image.naturalWidth, panel.height / image.naturalHeight);
    const w = image.naturalWidth * scale;
    const h = image.naturalHeight * scale;
    ctx.fillStyle = '#121418';
    ctx.fillRect(0, 0, panel.width, panel.height);
    ctx.drawImage(image, (panel.width - w) / 2, (panel.height - h) / 2, w, h);
    texture.needsUpdate = true;
  };
  updateScreen();

  const hinge = frame.rotation.x;
  scene.position.y = LAPTOP_REST_Y;
  const pose = (seconds: number, x: number, y: number) => {
    const angle = lidAngle(seconds);
    frame.rotation.x = hinge + angle;
    scene.rotation.set(LAPTOP_REST_ROTATION.x + x, LAPTOP_REST_ROTATION.y + y, 0);
    return angle !== 0;
  };
  const envelope = sampleObjectEnvelope(scene, pose);

  return {
    scene,
    envelope,
    updateScreen,
    pose,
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

export async function loadPhones(
  bytes: ArrayBuffer,
  images: HTMLImageElement[],
  maxAnisotropy = 1,
  filterMode: TextureFilterMode = 'anisotropic-mipmap'
) {
  if (
    images.length !== 2 ||
    images.some((image) => image.naturalWidth !== 780 || image.naturalHeight !== 1688)
  ) {
    throw new Error('Both mobile screenshots are required');
  }
  const panels = images.map(phonePanel);
  const { scene: product } = await new GLTFLoader().parseAsync(bytes, '');
  const screen = product.getObjectByName('Screen');
  const frame = product.getObjectByName('Frame');
  if (
    !(screen instanceof Mesh) ||
    !screen.geometry.hasAttribute('uv') ||
    !(frame instanceof Mesh) ||
    !(frame.material instanceof MeshStandardMaterial)
  ) {
    releaseMeshes(product);
    throw new Error('Missing phone frame or screen');
  }
  frame.material.color.set(0x1f2127);
  frame.material.metalness = 0.36;
  frame.material.roughness = 0.4;

  // Clone before assigning screens. Geometry and shell are shared within this
  // pair only. Each display owns a separate unlit sRGB texture.
  const lenses = product.clone(true);
  const originalDisplay = screen.material;
  const scene = new Group();
  scene.add(product, lenses);
  const textures = panels.map((panel, index) => {
    const texture = new CanvasTexture(panel);
    configureScreenTexture(texture, maxAnisotropy, filterMode);
    const display = (index === 0 ? product : lenses).getObjectByName('Screen') as Mesh;
    display.material = new MeshBasicMaterial({ map: texture, toneMapped: false });
    return texture;
  });
  originalDisplay.dispose();

  const { left, right, travel } = PHONE_LAYOUT;
  product.rotation.set(left.rx, left.ry, left.rz);
  lenses.rotation.set(right.rx, right.ry, right.rz);
  const pose = (seconds: number, x: number, y: number) => {
    const first = phoneOffset(seconds);
    const second = phoneOffset(seconds - 0.3);
    product.position.set(left.x, left.y + first * travel, left.z);
    lenses.position.set(right.x, right.y + second * travel, right.z);
    scene.rotation.set(x, y, 0);
    return second !== 0;
  };
  const envelope = sampleObjectEnvelope(scene, pose);

  return {
    scene,
    envelope,
    pose,
    dispose() {
      textures.forEach((texture) => texture.dispose());
      releaseMeshes(scene);
    },
  };
}
