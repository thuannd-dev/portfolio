import { Mesh, Vector3, type Object3D } from 'three';

export type Vec3 = readonly [number, number, number];

export const DEVICE_CAMERA_FOV = 36;
export const LAPTOP_CAMERA_Z = 9.0;
export const PHONES_CAMERA_Z = 11.2;

// Refined window-wide mouse parallax limits (~±3.15° X, ~±5.15° Y).
export const MAX_TILT_X = 0.055;
export const MAX_TILT_Y = 0.09;

export const LAPTOP_REST_ROTATION = { x: 0.05, y: -0.07 } as const;
export const LAPTOP_REST_Y = -0.5;

// Separated diagonal dual-iPhone layout (iphone-11.glb width = 2.155, height = 4.236).
// Centers at ±1.18 keep 0% horizontal overlap between both Screen meshes.
export const PHONE_LAYOUT = {
  travel: 0.42,
  left: { x: -1.18, y: 0.62, z: 0, rx: -0.025, ry: 0.13, rz: 0.04 },
  right: { x: 1.18, y: -0.44, z: 0.32, rx: -0.02, ry: -0.11, rz: -0.035 },
} as const;

export interface CameraProjection {
  fovDeg: number;
  aspect: number;
  cameraZ: number;
  zoom: number;
}

export interface FitCameraOptions {
  points: readonly Vec3[];
  fovDeg?: number;
  aspect: number;
  cameraZ: number;
  margin?: number;
  minZoom?: number;
  maxZoom?: number;
}

export function projectPointToCanvas(point: Vec3, camera: CameraProjection) {
  const dz = camera.cameraZ - point[2];
  const halfH = dz * Math.tan((camera.fovDeg * Math.PI) / 360);
  const halfW = halfH * camera.aspect;
  const ndcX = (point[0] * camera.zoom) / halfW;
  const ndcY = (point[1] * camera.zoom) / halfH;
  return {
    u: (ndcX + 1) / 2,
    v: (1 - ndcY) / 2,
  };
}

export function projectBoundsRect(points: readonly Vec3[], camera: CameraProjection) {
  let minU = Infinity;
  let maxU = -Infinity;
  let minV = Infinity;
  let maxV = -Infinity;
  for (const point of points) {
    const { u, v } = projectPointToCanvas(point, camera);
    if (u < minU) minU = u;
    if (u > maxU) maxU = u;
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
  }
  return { minU, maxU, minV, maxV };
}

/**
 * Compute the largest PerspectiveCamera zoom that keeps every sampled 3D point
 * inside [margin, 1 - margin] on both axes across all animation & tilt poses.
 */
export function fitDeviceBoundsToCamera({
  points,
  fovDeg = DEVICE_CAMERA_FOV,
  aspect,
  cameraZ,
  margin = 0.05,
  minZoom = 0.4,
  maxZoom = 2.4,
}: FitCameraOptions): number {
  if (!points.length || aspect <= 0) return 1;
  const tanHalfFov = Math.tan((fovDeg * Math.PI) / 360);
  const limit = Math.max(0.1, 1 - 2 * margin);
  let best = maxZoom;

  for (const [px, py, pz] of points) {
    const dz = cameraZ - pz;
    if (dz <= 0.1) continue;
    const halfH = dz * tanHalfFov;
    const halfW = halfH * aspect;
    const absX = Math.abs(px);
    const absY = Math.abs(py);
    if (absX > 1e-5) best = Math.min(best, (limit * halfW) / absX);
    if (absY > 1e-5) best = Math.min(best, (limit * halfH) / absY);
  }
  return Math.max(minZoom, Math.min(maxZoom, best));
}

const SAMPLE_TIMES = [0, 0.25, 0.55, 2] as const;
const SAMPLE_TILT_X = [-MAX_TILT_X, 0, MAX_TILT_X] as const;
const SAMPLE_TILT_Y = [-MAX_TILT_Y, 0, MAX_TILT_Y] as const;

/**
 * Sample the 8 transformed local bounding-box corners of every Mesh in `root`
 * across opening animation keyframes and extreme parallax angles.
 */
export function sampleObjectEnvelope(
  root: Object3D,
  pose: (seconds: number, tiltX: number, tiltY: number) => boolean
): Vec3[] {
  const meshes: { mesh: Mesh; corners: Vector3[] }[] = [];
  root.traverse((node) => {
    const mesh = node as Mesh;
    if (!mesh.isMesh) return;
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    const box = mesh.geometry.boundingBox;
    if (!box) return;
    const { min, max } = box;
    meshes.push({
      mesh,
      corners: [
        new Vector3(min.x, min.y, min.z),
        new Vector3(min.x, min.y, max.z),
        new Vector3(min.x, max.y, min.z),
        new Vector3(min.x, max.y, max.z),
        new Vector3(max.x, min.y, min.z),
        new Vector3(max.x, min.y, max.z),
        new Vector3(max.x, max.y, min.z),
        new Vector3(max.x, max.y, max.z),
      ],
    });
  });

  const points: Vec3[] = [];
  const tmp = new Vector3();

  for (const seconds of SAMPLE_TIMES) {
    for (const tx of SAMPLE_TILT_X) {
      for (const ty of SAMPLE_TILT_Y) {
        pose(seconds, tx, ty);
        root.updateMatrixWorld(true);
        for (const { mesh, corners } of meshes) {
          for (const corner of corners) {
            tmp.copy(corner).applyMatrix4(mesh.matrixWorld);
            points.push([tmp.x, tmp.y, tmp.z]);
          }
        }
      }
    }
  }

  // Restore to a clean resting pose after sampling.
  pose(2, 0, 0);
  root.updateMatrixWorld(true);
  return points;
}
