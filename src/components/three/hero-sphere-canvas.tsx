'use client';

import { useEffect, useRef, useState } from 'react';
import { useTheme } from 'next-themes';
import * as THREE from 'three';
import { resolveEffectivePalette } from '@/lib/theme';
import { cn } from '@/lib/utils';

const VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  varying vec3 vNormal;
  varying vec3 vPosition;
  varying float vNoise;

  // Classic 3D Simplex-style hash noise (self-contained, fast)
  vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
  vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
  vec4 permute(vec4 x) { return mod289(((x * 34.0) + 1.0) * x); }
  vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

  float snoise(vec3 v) {
    const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
    const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);

    vec3 i  = floor(v + dot(v, C.yyy));
    vec3 x0 = v - i + dot(i, C.xxx);

    vec3 g = step(x0.yzx, x0.xyz);
    vec3 l = 1.0 - g;
    vec3 i1 = min(g.xyz, l.zxy);
    vec3 i2 = max(g.xyz, l.zxy);

    vec3 x1 = x0 - i1 + C.xxx;
    vec3 x2 = x0 - i2 + C.yyy;
    vec3 x3 = x0 - D.yyy;

    i = mod289(i);
    vec4 p = permute(permute(permute(
              i.z + vec4(0.0, i1.z, i2.z, 1.0))
            + i.y + vec4(0.0, i1.y, i2.y, 1.0))
            + i.x + vec4(0.0, i1.x, i2.x, 1.0));

    float n_ = 0.142857142857;
    vec3 ns = n_ * D.wyz - D.xzx;

    vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
    vec4 x_ = floor(j * ns.z);
    vec4 y_ = floor(j - 7.0 * x_);

    vec4 x = x_ * ns.x + ns.yyyy;
    vec4 y = y_ * ns.x + ns.yyyy;
    vec4 h = 1.0 - abs(x) - abs(y);

    vec4 b0 = vec4(x.xy, y.xy);
    vec4 b1 = vec4(x.zw, y.zw);

    vec4 s0 = floor(b0) * 2.0 + 1.0;
    vec4 s1 = floor(b1) * 2.0 + 1.0;
    vec4 sh = -step(h, vec4(0.0));

    vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
    vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;

    vec3 p0 = vec3(a0.xy, h.x);
    vec3 p1 = vec3(a0.zw, h.y);
    vec3 p2 = vec3(a1.xy, h.z);
    vec3 p3 = vec3(a1.zw, h.w);

    vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
    p0 *= norm.x;
    p1 *= norm.y;
    p2 *= norm.z;
    p3 *= norm.w;

    vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
    m = m * m;
    return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
  }

  float fbm(vec3 p) {
    float value = 0.0;
    float amp = 0.55;
    float freq = 1.0;
    for (int i = 0; i < 4; i++) {
      value += amp * snoise(p * freq);
      freq *= 2.05;
      amp *= 0.48;
    }
    return value;
  }

  void main() {
    vec3 samplePos = position * 0.68 + vec3(uTime * 0.18, uTime * 0.12, uTime * 0.15);
    float n = fbm(samplePos);
    vNoise = n;

    vec3 displaced = position + normal * (n * 0.48);

    // Finite-difference approximate normal for crisp lighting ridges
    float eps = 0.03;
    float nx = fbm(samplePos + vec3(eps, 0.0, 0.0)) - n;
    float ny = fbm(samplePos + vec3(0.0, eps, 0.0)) - n;
    float nz = fbm(samplePos + vec3(0.0, 0.0, eps)) - n;
    vec3 perturbedNormal = normalize(normal - vec3(nx, ny, nz) * 1.45);

    vec4 mvPosition = modelViewMatrix * vec4(displaced, 1.0);
    vNormal = normalize(normalMatrix * perturbedNormal);
    vPosition = -mvPosition.xyz;

    gl_Position = projectionMatrix * mvPosition;
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uColorBase;
  uniform vec3 uColorMid;
  uniform vec3 uColorMint;
  uniform vec3 uColorLime;
  uniform float uLightMode;

  varying vec3 vNormal;
  varying vec3 vPosition;
  varying float vNoise;

  void main() {
    vec3 N = normalize(vNormal);
    vec3 V = normalize(vPosition);
    vec3 L = normalize(vec3(0.7, 0.85, 1.0));
    vec3 L2 = normalize(vec3(-0.9, -0.4, 0.6));

    float diff = max(dot(N, L), 0.0);
    float backDiff = max(dot(N, L2), 0.0);
    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.8);

    vec3 H = normalize(L + V);
    float spec = pow(max(dot(N, H), 0.0), 28.0);

    float ridge = smoothstep(-0.35, 0.55, vNoise);

    vec3 col = mix(uColorBase, uColorMid, ridge * 0.85 + diff * 0.35);
    col = mix(col, uColorMint, smoothstep(0.18, 0.88, diff * ridge) * 0.72);
    col += uColorLime * fresnel * (uLightMode > 0.5 ? 0.52 : 0.78);
    col += uColorMint * backDiff * (uLightMode > 0.5 ? 0.16 : 0.28);
    col += uColorLime * spec * (uLightMode > 0.5 ? 0.22 : 0.32);

    float alpha = mix(0.86, 0.96, fresnel + diff * 0.3);
    if (uLightMode > 0.5) {
      alpha *= 0.62;
    }

    gl_FragColor = vec4(col, alpha);
  }
`;

function spherePalette(light: boolean) {
  return light
    ? { base: '#cfd7c9', mid: '#a7c4b0', mint: '#62c997', lime: '#b4de28', mode: 1 }
    : { base: '#101510', mid: '#163928', mint: '#55d99c', lime: '#c8f135', mode: 0 };
}

export function HeroSphereCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const materialRef = useRef<THREE.ShaderMaterial | null>(null);
  const renderOnceRef = useRef<(() => void) | null>(null);
  const { resolvedTheme, systemTheme } = useTheme();
  const effective = resolveEffectivePalette(resolvedTheme, systemTheme);
  const [webglReady, setWebglReady] = useState(false);
  const [webglFailed, setWebglFailed] = useState(false);

  // Update shader palette smoothly when Dark / Light theme toggles (including under reduced motion)
  useEffect(() => {
    const mat = materialRef.current;
    if (!mat || (!resolvedTheme && !systemTheme)) return;

    const palette = spherePalette(effective === 'light');
    mat.uniforms.uColorBase.value.set(palette.base);
    mat.uniforms.uColorMid.value.set(palette.mid);
    mat.uniforms.uColorMint.value.set(palette.mint);
    mat.uniforms.uColorLime.value.set(palette.lime);
    mat.uniforms.uLightMode.value = palette.mode;

    // Force an immediate single-frame redraw so reduced-motion static frames reflect theme changes
    renderOnceRef.current?.();
  }, [effective, resolvedTheme, systemTheme]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let prefersReducedMotion = motionQuery.matches;
    let renderer: THREE.WebGLRenderer;

    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    const onContextLost = (event: Event) => {
      event.preventDefault();
      setWebglFailed(true);
    };
    const onContextRestored = () => {
      setWebglFailed(false);
    };
    canvas.addEventListener('webglcontextlost', onContextLost);
    canvas.addEventListener('webglcontextrestored', onContextRestored);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(44, 1, 0.1, 100);
    camera.position.z = 6.2;

    const initial = spherePalette(getComputedStyle(document.documentElement).colorScheme !== 'dark');

    const material = new THREE.ShaderMaterial({
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      transparent: true,
      uniforms: {
        uTime: { value: 0 },
        uColorBase: { value: new THREE.Color(initial.base) },
        uColorMid: { value: new THREE.Color(initial.mid) },
        uColorMint: { value: new THREE.Color(initial.mint) },
        uColorLime: { value: new THREE.Color(initial.lime) },
        uLightMode: { value: initial.mode },
      },
    });
    materialRef.current = material;

    const geometry = new THREE.IcosahedronGeometry(2.25, 64);
    const mesh = new THREE.Mesh(geometry, material);
    scene.add(mesh);

    const pointer = { targetX: 0, targetY: 0, currentX: 0, currentY: 0 };

    const updateSize = () => {
      const parent = canvas.parentElement;
      const width = parent ? parent.clientWidth : window.innerWidth;
      const height = parent ? parent.clientHeight : window.innerHeight;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.setSize(width, height, false);
      camera.aspect = width / Math.max(height, 1);
      camera.updateProjectionMatrix();

      if (width < 768) {
        mesh.position.set(0.6, 0.75, -0.4);
        mesh.scale.setScalar(0.82);
      } else if (width < 1100) {
        mesh.position.set(1.55, 0.2, 0);
        mesh.scale.setScalar(0.95);
      } else {
        mesh.position.set(2.05, 0.18, 0);
        mesh.scale.setScalar(1.06);
      }

      if (prefersReducedMotion) {
        renderer.render(scene, camera);
      }
    };

    updateSize();
    window.addEventListener('resize', updateSize, { passive: true });

    const onPointerMove = (e: PointerEvent) => {
      pointer.targetX = (e.clientX / window.innerWidth - 0.5) * 0.9;
      pointer.targetY = (e.clientY / window.innerHeight - 0.5) * 0.7;
    };

    if (!prefersReducedMotion) {
      window.addEventListener('pointermove', onPointerMove, { passive: true });
    }

    let rafId = 0;
    let isVisible = true;
    const startTime = performance.now();

    const renderStaticFrame = () => {
      renderer.render(scene, camera);
    };
    renderOnceRef.current = renderStaticFrame;

    const renderFrame = (now: number) => {
      if (!isVisible || prefersReducedMotion) {
        rafId = 0;
        return;
      }

      const elapsed = (now - startTime) * 0.001;
      material.uniforms.uTime.value = elapsed;

      pointer.currentX += (pointer.targetX - pointer.currentX) * 0.05;
      pointer.currentY += (pointer.targetY - pointer.currentY) * 0.05;

      mesh.rotation.y = elapsed * 0.12 + pointer.currentX;
      mesh.rotation.x = pointer.currentY * 0.8;
      mesh.rotation.z = elapsed * 0.04;

      renderer.render(scene, camera);
      rafId = requestAnimationFrame(renderFrame);
    };

    const handleMotionPreferenceChange = (e: MediaQueryListEvent) => {
      prefersReducedMotion = e.matches;
      if (prefersReducedMotion) {
        window.removeEventListener('pointermove', onPointerMove);
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
        renderStaticFrame();
      } else {
        window.addEventListener('pointermove', onPointerMove, { passive: true });
        if (isVisible && !rafId) {
          rafId = requestAnimationFrame(renderFrame);
        }
      }
    };
    motionQuery.addEventListener('change', handleMotionPreferenceChange);

    const observer = new IntersectionObserver(
      ([entry]) => {
        isVisible = entry.isIntersecting;
        if (isVisible && !prefersReducedMotion && !rafId) {
          rafId = requestAnimationFrame(renderFrame);
        }
      },
      { threshold: 0.02 }
    );
    observer.observe(canvas);

    if (prefersReducedMotion) {
      renderStaticFrame();
      setWebglReady(true);
    } else {
      renderStaticFrame();
      setWebglReady(true);
      rafId = requestAnimationFrame(renderFrame);
    }

    return () => {
      observer.disconnect();
      motionQuery.removeEventListener('change', handleMotionPreferenceChange);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);
      window.removeEventListener('resize', updateSize);
      window.removeEventListener('pointermove', onPointerMove);
      if (rafId) cancelAnimationFrame(rafId);
      geometry.dispose();
      material.dispose();
      renderer.dispose();
      materialRef.current = null;
      renderOnceRef.current = null;
    };
  }, []);

  const isLight = effective === 'light';
  const showFallback = webglFailed || !webglReady;

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      {/* Static ambient gradient fallback when WebGL is unavailable, lost, or initializing */}
      <div
        className={cn(
          'absolute inset-0 transition-opacity duration-700',
          showFallback ? 'opacity-100' : 'opacity-0'
        )}
        style={{
          background: isLight
            ? 'radial-gradient(circle at 74% 48%, rgba(98, 201, 151, 0.24) 0%, rgba(180, 222, 40, 0.16) 24%, rgba(167, 196, 176, 0.18) 48%, transparent 72%)'
            : 'radial-gradient(circle at 74% 48%, rgba(124, 240, 176, 0.22) 0%, rgba(200, 241, 53, 0.14) 24%, rgba(22, 57, 40, 0.26) 48%, transparent 72%)',
        }}
      />

      {!webglFailed && (
        <canvas
          ref={canvasRef}
          className={cn(
            'absolute inset-0 h-full w-full transition-opacity duration-700',
            webglReady ? 'opacity-100' : 'opacity-0'
          )}
        />
      )}
    </div>
  );
}
