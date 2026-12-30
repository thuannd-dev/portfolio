import fs from 'node:fs';
import path from 'node:path';
import type { Locator } from '@playwright/test';
import sharp from 'sharp';
import { Group, Mesh, Vector3, type Object3D } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  DEVICE_CAMERA_FOV,
  fitDeviceBoundsToCamera,
  LAPTOP_CAMERA_Z,
  LAPTOP_REST_ROTATION,
  LAPTOP_REST_Y,
  PHONE_LAYOUT,
  PHONES_CAMERA_Z,
  projectBoundsRect,
  sampleObjectEnvelope,
  type Vec3,
} from '../../../src/components/three/devices/device-framing';
import { lidAngle, phoneOffset } from '../../../src/components/three/devices/device-motion';

export interface ProjectedRect {
  x: number;
  y: number;
  w: number;
  h: number;
  area: number;
}

interface CachedLaptopGeometry {
  envelope: Vec3[];
  screenVertices: Vec3[];
}

interface CachedPhonesGeometry {
  envelope: Vec3[];
  leftScreenVertices: Vec3[];
  rightScreenVertices: Vec3[];
}

const PUBLIC_DIR = path.resolve(process.cwd(), 'public');
let laptopCache: Promise<CachedLaptopGeometry> | undefined;
let phonesCache: Promise<CachedPhonesGeometry> | undefined;

async function parseGlb(relPath: string): Promise<Object3D> {
  const buf = fs.readFileSync(path.join(PUBLIC_DIR, relPath.replace(/^\//, '')));
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  return new Promise((resolve, reject) => {
    new GLTFLoader().parse(ab, '', (gltf) => resolve(gltf.scene), reject);
  });
}

function isMesh(node: Object3D | null | undefined): node is Mesh {
  return Boolean(node && (node as Mesh).isMesh);
}

function collectWorldVertices(root: Object3D): Vec3[] {
  const pts: Vec3[] = [];
  const tmp = new Vector3();
  root.updateMatrixWorld(true);
  root.traverse((node) => {
    if (!isMesh(node)) return;
    const pos = node.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      tmp.fromBufferAttribute(pos, i).applyMatrix4(node.matrixWorld);
      pts.push([tmp.x, tmp.y, tmp.z]);
    }
  });
  return pts;
}

function loadLaptopGeometry(): Promise<CachedLaptopGeometry> {
  if (!laptopCache) {
    laptopCache = (async () => {
      const laptop = await parseGlb('/models/portfolio/macbook-pro.glb');
      const frame = laptop.getObjectByName('Frame');
      const screen = frame?.getObjectByName('Screen');
      if (!isMesh(frame) || !isMesh(screen)) {
        throw new Error('Missing laptop Frame or Screen mesh');
      }
      const hinge = frame.rotation.x;
      laptop.position.y = LAPTOP_REST_Y;
      const pose = (seconds: number, tx: number, ty: number) => {
        const angle = lidAngle(seconds);
        frame.rotation.x = hinge + angle;
        laptop.rotation.set(LAPTOP_REST_ROTATION.x + tx, LAPTOP_REST_ROTATION.y + ty, 0);
        return angle !== 0;
      };
      const envelope = sampleObjectEnvelope(laptop, pose);
      pose(2, 0, 0);
      laptop.updateMatrixWorld(true);
      const screenVertices = collectWorldVertices(screen);
      return { envelope, screenVertices };
    })();
  }
  return laptopCache;
}

function loadPhonesGeometry(): Promise<CachedPhonesGeometry> {
  if (!phonesCache) {
    phonesCache = (async () => {
      const product = await parseGlb('/models/portfolio/iphone-11.glb');
      const lenses = product.clone(true);
      const group = new Group();
      group.add(product, lenses);
      const { left, right, travel } = PHONE_LAYOUT;
      product.rotation.set(left.rx, left.ry, left.rz);
      lenses.rotation.set(right.rx, right.ry, right.rz);
      const pose = (seconds: number, tx: number, ty: number) => {
        const first = phoneOffset(seconds);
        const second = phoneOffset(seconds - 0.3);
        product.position.set(left.x, left.y + first * travel, left.z);
        lenses.position.set(right.x, right.y + second * travel, right.z);
        group.rotation.set(tx, ty, 0);
        return second !== 0;
      };
      const envelope = sampleObjectEnvelope(group, pose);
      pose(2, 0, 0);
      group.updateMatrixWorld(true);
      const leftScreen = product.getObjectByName('Screen');
      const rightScreen = lenses.getObjectByName('Screen');
      if (!leftScreen || !rightScreen) throw new Error('Missing phone Screen mesh');
      return {
        envelope,
        leftScreenVertices: collectWorldVertices(leftScreen),
        rightScreenVertices: collectWorldVertices(rightScreen),
      };
    })();
  }
  return phonesCache;
}

function toPixelRect(
  uvRect: { minU: number; maxU: number; minV: number; maxV: number },
  width: number,
  height: number
): ProjectedRect {
  const x = Math.max(0, Math.floor(uvRect.minU * width));
  const y = Math.max(0, Math.floor(uvRect.minV * height));
  const x2 = Math.min(width, Math.ceil(uvRect.maxU * width));
  const y2 = Math.min(height, Math.ceil(uvRect.maxV * height));
  const w = Math.max(1, x2 - x);
  const h = Math.max(1, y2 - y);
  return { x, y, w, h, area: w * h };
}

async function projectLaptop(width: number, height: number, includeChassis: boolean): Promise<ProjectedRect> {
  const { envelope, screenVertices } = await loadLaptopGeometry();
  const aspect = width / height;
  const zoom = fitDeviceBoundsToCamera({
    points: envelope,
    fovDeg: DEVICE_CAMERA_FOV,
    aspect,
    cameraZ: LAPTOP_CAMERA_Z,
    margin: 0.05,
  });
  const uv = projectBoundsRect(includeChassis ? envelope : screenVertices, {
    fovDeg: DEVICE_CAMERA_FOV,
    aspect,
    cameraZ: LAPTOP_CAMERA_Z,
    zoom,
  });
  return toPixelRect(uv, width, height);
}

export const projectLaptopScreen = (width: number, height: number) => projectLaptop(width, height, false);
export const projectLaptopEnvelope = (width: number, height: number) => projectLaptop(width, height, true);

export async function projectPhoneScreens(
  width: number,
  height: number
): Promise<{ left: ProjectedRect; right: ProjectedRect }> {
  const { envelope, leftScreenVertices, rightScreenVertices } = await loadPhonesGeometry();
  const aspect = width / height;
  const zoom = fitDeviceBoundsToCamera({
    points: envelope,
    fovDeg: DEVICE_CAMERA_FOV,
    aspect,
    cameraZ: PHONES_CAMERA_Z,
    margin: 0.05,
  });
  const camera = { fovDeg: DEVICE_CAMERA_FOV, aspect, cameraZ: PHONES_CAMERA_Z, zoom };
  return {
    left: toPixelRect(projectBoundsRect(leftScreenVertices, camera), width, height),
    right: toPixelRect(projectBoundsRect(rightScreenVertices, camera), width, height),
  };
}

export interface ScreenSampler {
  width: number;
  height: number;
  /**
   * Sample pixels strictly inside a screen-relative ROI [u0, u1] x [v0, v1]
   * within `screen` and return both the raw match count and the ratio normalized
   * to the actual projected screen area (screen.w * screen.h).
   */
  sample(
    screen: ProjectedRect,
    u0: number,
    v0: number,
    u1: number,
    v1: number,
    match: (r: number, g: number, b: number) => boolean
  ): { count: number; screenRatio: number; roiRatio: number };
}

export async function captureCanvasSampler(canvas: Locator): Promise<ScreenSampler> {
  const shot = await canvas.screenshot({ animations: 'disabled' });
  const { data, info } = await sharp(shot).removeAlpha().raw().toBuffer({ resolveWithObject: true });

  return {
    width: info.width,
    height: info.height,
    sample(screen, u0, v0, u1, v1, match) {
      const startX = Math.max(0, Math.floor(screen.x + u0 * screen.w));
      const endX = Math.min(info.width, Math.ceil(screen.x + u1 * screen.w));
      const startY = Math.max(0, Math.floor(screen.y + v0 * screen.h));
      const endY = Math.min(info.height, Math.ceil(screen.y + v1 * screen.h));
      let count = 0;
      for (let row = startY; row < endY; row++) {
        for (let col = startX; col < endX; col++) {
          const i = (row * info.width + col) * info.channels;
          if (match(data[i], data[i + 1], data[i + 2])) count++;
        }
      }
      const roiArea = Math.max(1, (endX - startX) * (endY - startY));
      return {
        count,
        screenRatio: count / screen.area,
        roiRatio: count / roiArea,
      };
    },
  };
}

export async function measureGraphRagScreen(canvas: Locator) {
  const sampler = await captureCanvasSampler(canvas);
  const screen = await projectLaptopScreen(sampler.width, sampler.height);
  const blue = (r: number, g: number, b: number) => b - r >= 70 && b >= 110 && r <= 100;
  const bright = sampler.sample(screen, 0.04, 0.06, 0.96, 0.94, (r, g, b) => Math.min(r, g, b) > 205);
  const newChat = sampler.sample(screen, 0.01, 0.14, 0.2, 0.3, blue);
  const send = sampler.sample(screen, 0.78, 0.72, 0.97, 0.96, blue);
  return {
    bright: bright.screenRatio > 0.6,
    menu: newChat.screenRatio > 0.0018 && newChat.count >= 35,
    send: send.screenRatio > 0.00045 && send.count >= 10,
  };
}

export async function measureReactivitiesScreen(canvas: Locator) {
  const sampler = await captureCanvasSampler(canvas);
  const screen = await projectLaptopScreen(sampler.width, sampler.height);
  const banner = sampler.sample(screen, 0.01, 0.03, 0.99, 0.17, (r, g, b) => b > 95 && b > r + 60);
  const feed = sampler.sample(screen, 0.06, 0.17, 0.66, 0.94, (r, g, b) => Math.min(r, g, b) > 210);
  const calendar = sampler.sample(
    screen,
    0.66,
    0.44,
    0.96,
    0.92,
    (r, g, b) => r > 180 && g > 170 && b < 155
  );
  return {
    banner: banner.screenRatio > 0.035 && banner.count >= 600,
    feed: feed.screenRatio > 0.32,
    calendar: calendar.screenRatio > 0.0007 && calendar.count >= 12,
  };
}

export async function measureGlassesScreens(canvas: Locator) {
  const sampler = await captureCanvasSampler(canvas);
  const { left, right } = await projectPhoneScreens(sampler.width, sampler.height);
  const dark = (r: number, g: number, b: number) => Math.max(r, g, b) < 80;
  const white = (r: number, g: number, b: number) => Math.min(r, g, b) > 210;
  const photo = sampler.sample(
    left,
    0.2,
    0.22,
    0.8,
    0.44,
    (r, g, b) => r < 150 && g > r + 5 && b > r + 3
  );
  const tryOn = sampler.sample(left, 0.34, 0.48, 0.72, 0.6, dark);
  const paper = sampler.sample(right, 0.06, 0.14, 0.94, 0.92, white);
  const choiceBands: [number, number][] = [
    [0.56, 0.68],
    [0.69, 0.81],
    [0.82, 0.94],
  ];
  const choices = choiceBands.map(([v0, v1]) => {
    const hit = sampler.sample(right, 0.1, v0, 0.42, v1, dark);
    return hit.screenRatio > 0.0016 && hit.count >= 40;
  });
  return {
    photo: photo.screenRatio > 0.0025 && photo.count >= 70,
    tryOn: tryOn.screenRatio > 0.0015 && tryOn.count >= 40,
    paper: paper.screenRatio > 0.5,
    choices,
  };
}
