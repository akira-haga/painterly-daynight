import { float, Fn, mix, screenUV, texture, uv, vec2, vec4 } from "three/tsl";
import * as THREE from "three/webgpu";
import { grainPass, type GrainNode } from "../effects/GrainNode";
import { kuwaharaPass, type KuwaharaNode } from "../effects/KuwaharaNode";
import { tensorPass } from "../effects/TensorNode";
import { blurredTensor, withBakeState } from "./bake-utils";

// Close to the on-screen pixel density. A finer bake gets averaged away when it
// is minified, which hides the brush strokes.
const BAKE_SIZE = 1024;
const TENSOR_SIZE = BAKE_SIZE / 2;
// The filter is split into several draws so that a slow GPU never gets one
// submission long enough to trip the driver watchdog.
const TILES_PER_SIDE = 4;

const EDGE_FADE_TEXELS = 3;

// Islands are filtered separately, so their strokes do not line up where they
// meet on the model. The original lightmap does, so fade to it at the borders.
const blendIslandEdges = (
  filteredNode: THREE.Node<"vec4">,
  sourceNode: THREE.TextureNode,
  lightmap: THREE.Texture,
) =>
  Fn(() => {
    const coverage = float(0).toVar();
    for (const radius of [EDGE_FADE_TEXELS / 2, EDGE_FADE_TEXELS]) {
      for (let i = 0; i < 8; i++) {
        const angle = (i * Math.PI) / 4;
        const offset = vec2(Math.cos(angle), Math.sin(angle)).mul(
          radius / BAKE_SIZE,
        );
        coverage.addAssign(sourceNode.sample(screenUV.add(offset)).a.div(16));
      }
    }
    const original = texture(lightmap, screenUV).rgb;
    const fade = coverage.smoothstep(0.55, 1);
    return vec4(mix(original, filteredNode.rgb, fade), 1);
  })();

// Runs the grain and Kuwahara passes once in UV space, so the result can be
// used as a regular lightmap with no per-frame filtering cost.
export function createLightmapKuwahara(
  renderer: THREE.WebGPURenderer,
  geometry: THREE.BufferGeometry,
  lightmap: THREE.Texture,
) {
  const sourceTarget = new THREE.RenderTarget(BAKE_SIZE, BAKE_SIZE, {
    type: THREE.HalfFloatType,
    depthBuffer: false,
  });
  const tensorTarget = new THREE.RenderTarget(TENSOR_SIZE, TENSOR_SIZE, {
    type: THREE.HalfFloatType,
    depthBuffer: false,
  });
  const outputTarget = new THREE.RenderTarget(BAKE_SIZE, BAKE_SIZE, {
    colorSpace: THREE.SRGBColorSpace,
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    anisotropy: 4,
  });

  // Unwrap the mesh onto the target. Alpha marks the texels covered by an
  // island, so the filter can ignore the empty space between them.
  const grainNode = grainPass(texture(lightmap, uv())) as unknown as GrainNode;
  const unwrapMaterial = new THREE.NodeMaterial();
  unwrapMaterial.vertexNode = vec4(
    uv().x.mul(2).sub(1),
    uv().y.mul(2).oneMinus(),
    0,
    1,
  );
  unwrapMaterial.fragmentNode = grainNode;
  unwrapMaterial.side = THREE.DoubleSide;
  unwrapMaterial.depthTest = false;
  unwrapMaterial.depthWrite = false;
  const unwrapMesh = new THREE.Mesh(geometry, unwrapMaterial);
  unwrapMesh.frustumCulled = false;
  const unwrapScene = new THREE.Scene();
  unwrapScene.add(unwrapMesh);
  const unwrapCamera = new THREE.OrthographicCamera();

  const sourceNode = texture(sourceTarget.texture);
  const tensorMaterial = new THREE.NodeMaterial();
  tensorMaterial.fragmentNode = tensorPass(sourceNode, true);

  const kuwaharaNode = kuwaharaPass(
    sourceNode,
    blurredTensor(tensorTarget.texture, TENSOR_SIZE),
    9,
    true,
  ) as unknown as KuwaharaNode;
  const kuwaharaMaterial = new THREE.NodeMaterial();
  kuwaharaMaterial.fragmentNode = blendIslandEdges(
    kuwaharaNode,
    sourceNode,
    lightmap,
  );
  const quad = new THREE.QuadMesh(tensorMaterial);

  const bake = (radius: number, grain: number) => {
    kuwaharaNode.radius.value = radius;
    grainNode.amount.value = grain;

    withBakeState(renderer, () => {
      renderer.setRenderTarget(sourceTarget);
      renderer.render(unwrapScene, unwrapCamera);

      quad.material = tensorMaterial;
      renderer.setRenderTarget(tensorTarget);
      quad.render(renderer);

      quad.material = kuwaharaMaterial;
      renderer.setRenderTarget(outputTarget);
      renderer.clear();
      renderer.autoClear = false;
      const tileSize = BAKE_SIZE / TILES_PER_SIDE;
      const lastTile = TILES_PER_SIDE ** 2 - 1;
      outputTarget.scissorTest = true;
      for (let tile = 0; tile <= lastTile; tile++) {
        outputTarget.scissor.set(
          (tile % TILES_PER_SIDE) * tileSize,
          Math.floor(tile / TILES_PER_SIDE) * tileSize,
          tileSize,
          tileSize,
        );
        outputTarget.texture.generateMipmaps = tile === lastTile;
        quad.render(renderer);
      }
      outputTarget.scissorTest = false;
    });
  };

  const dispose = () => {
    sourceTarget.dispose();
    tensorTarget.dispose();
    outputTarget.dispose();
    unwrapMaterial.dispose();
    tensorMaterial.dispose();
    kuwaharaMaterial.dispose();
  };

  return { texture: outputTarget.texture, bake, dispose };
}
