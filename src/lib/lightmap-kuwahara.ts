import { texture, uv, vec4 } from "three/tsl";
import * as THREE from "three/webgpu";
import { grainPass, type GrainNode } from "../effects/GrainNode";
import { kuwaharaPass, type KuwaharaNode } from "../effects/KuwaharaNode";
import { tensorPass } from "../effects/TensorNode";
import { blurredTensor, withBakeState } from "./bake-utils";

const BAKE_SIZE = 2048;
const TENSOR_SIZE = BAKE_SIZE / 2;
// The filter is split into several draws so that a slow GPU never gets one
// submission long enough to trip the driver watchdog.
const TILES_PER_SIDE = 4;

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
  kuwaharaMaterial.fragmentNode = kuwaharaNode;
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
