import {
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshDepthMaterial,
  OrthographicCamera,
  PlaneGeometry,
  ShaderMaterial,
  WebGLRenderTarget,
  type Scene,
  type WebGLRenderer,
} from 'three';
import { HorizontalBlurShader } from 'three/addons/shaders/HorizontalBlurShader.js';
import { VerticalBlurShader } from 'three/addons/shaders/VerticalBlurShader.js';

interface ContactShadowOptions {
  size: number;
  kind: 'laptop' | 'phones';
}

/**
 * 2-pass separable Gaussian WebGL contact shadow projected onto a transparent
 * plane behind the floating 3D hardware, with pose-key caching and full GPU disposal.
 */
export function createContactShadow({ size, kind }: ContactShadowOptions) {
  const planeWidth = kind === 'phones' ? 7.6 : 7.8;
  const planeHeight = kind === 'phones' ? 7.8 : 7.4;
  const cameraDepth = kind === 'phones' ? 2.4 : 3.2;
  const shadowOpacity = kind === 'phones' ? 0.46 : 0.48;
  const shadowDarkness = kind === 'phones' ? 2.3 : 2.35;
  const blurAmount = 4.4;

  const group = new Group();
  group.position.set(0, 0, kind === 'phones' ? -0.78 : -0.92);
  group.rotateX(Math.PI / 2);

  const renderTarget = new WebGLRenderTarget(size, size, {
    generateMipmaps: false,
  });
  // Blur target never needs depth or stencil buffers.
  const renderTargetBlur = new WebGLRenderTarget(size, size, {
    generateMipmaps: false,
    depthBuffer: false,
    stencilBuffer: false,
  });

  const planeGeometry = new PlaneGeometry(planeWidth, planeHeight).rotateX(Math.PI / 2);
  const planeMaterial = new MeshBasicMaterial({
    map: renderTarget.texture,
    opacity: shadowOpacity,
    transparent: true,
    depthWrite: false,
  });
  const receiverPlane = new Mesh(planeGeometry, planeMaterial);
  receiverPlane.scale.y = -1;
  group.add(receiverPlane);

  const blurPlane = new Mesh(planeGeometry);
  blurPlane.visible = false;
  group.add(blurPlane);

  const shadowCamera = new OrthographicCamera(
    -planeWidth / 2,
    planeWidth / 2,
    planeHeight / 2,
    -planeHeight / 2,
    0,
    cameraDepth
  );
  shadowCamera.rotation.x = Math.PI / 2;
  group.add(shadowCamera);

  const depthMaterial = new MeshDepthMaterial();
  depthMaterial.userData.darkness = { value: shadowDarkness };
  depthMaterial.onBeforeCompile = (shader) => {
    shader.uniforms.darkness = depthMaterial.userData.darkness;
    shader.fragmentShader = `
      uniform float darkness;
      ${shader.fragmentShader.replace(
        'gl_FragColor = vec4( vec3( 1.0 - fragCoordZ ), opacity );',
        'gl_FragColor = vec4( vec3( 0.0 ), ( 1.0 - fragCoordZ ) * darkness );'
      )}
    `;
  };
  depthMaterial.depthTest = false;
  depthMaterial.depthWrite = false;

  const horizontalBlurMaterial = new ShaderMaterial(HorizontalBlurShader);
  horizontalBlurMaterial.depthTest = false;
  const verticalBlurMaterial = new ShaderMaterial(VerticalBlurShader);
  verticalBlurMaterial.depthTest = false;

  let lastPoseKey = '';

  function blurPass(renderer: WebGLRenderer, amount: number) {
    blurPlane.visible = true;

    blurPlane.material = horizontalBlurMaterial;
    horizontalBlurMaterial.uniforms.tDiffuse.value = renderTarget.texture;
    horizontalBlurMaterial.uniforms.h.value = amount / 256;
    renderer.setRenderTarget(renderTargetBlur);
    renderer.render(blurPlane, shadowCamera);

    blurPlane.material = verticalBlurMaterial;
    verticalBlurMaterial.uniforms.tDiffuse.value = renderTargetBlur.texture;
    verticalBlurMaterial.uniforms.v.value = amount / 256;
    renderer.setRenderTarget(renderTarget);
    renderer.render(blurPlane, shadowCamera);

    blurPlane.visible = false;
  }

  return {
    group,
    render(renderer: WebGLRenderer, scene: Scene, poseKey: string) {
      if (poseKey === lastPoseKey) return;
      const initialBackground = scene.background;
      try {
        scene.background = null;
        // Keep the receiver plane out of the depth pass so it never self-shadows.
        group.visible = false;
        scene.overrideMaterial = depthMaterial;
        renderer.setRenderTarget(renderTarget);
        renderer.render(scene, shadowCamera);
        scene.overrideMaterial = null;

        blurPass(renderer, blurAmount);
        blurPass(renderer, blurAmount * 0.4);
        lastPoseKey = poseKey;
      } finally {
        scene.overrideMaterial = null;
        scene.background = initialBackground;
        blurPlane.visible = false;
        group.visible = true;
        renderer.setRenderTarget(null);
      }
    },
    dispose() {
      renderTarget.dispose();
      renderTargetBlur.dispose();
      planeGeometry.dispose();
      planeMaterial.dispose();
      depthMaterial.dispose();
      horizontalBlurMaterial.dispose();
      verticalBlurMaterial.dispose();
    },
  };
}
