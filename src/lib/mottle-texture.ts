import { texture, vec4 } from "three/tsl";
import * as THREE from "three/webgpu";
import { grainPass } from "../effects/GrainNode";
import { kuwaharaPass } from "../effects/KuwaharaNode";
import { MOTTLE_BASE, MOTTLE_GRAIN, MOTTLE_SIZE } from "../effects/MottleNode";
import { tensorPass } from "../effects/TensorNode";
import { blurredTensor, withBakeState } from "./bake-utils";

const KUWAHARA_RADIUS = 6;

// Grain on a flat color, smeared by Kuwahara: the same paint-like mottling the
// screen-space filter leaves on flat areas, as a small tiling texture.
export function createMottleTexture(renderer: THREE.WebGPURenderer) {
  const createTarget = () =>
    new THREE.RenderTarget(MOTTLE_SIZE, MOTTLE_SIZE, {
      type: THREE.HalfFloatType,
      depthBuffer: false,
      wrapS: THREE.RepeatWrapping,
      wrapT: THREE.RepeatWrapping,
    });
  const sourceTarget = createTarget();
  const tensorTarget = createTarget();
  const outputTarget = createTarget();
  outputTarget.texture.minFilter = THREE.NearestFilter;
  outputTarget.texture.magFilter = THREE.NearestFilter;

  const createMaterial = (fragmentNode: THREE.Node) => {
    const material = new THREE.NodeMaterial();
    material.fragmentNode = fragmentNode;
    return material;
  };
  const flatColor = vec4(
    MOTTLE_BASE ** 2,
    MOTTLE_BASE ** 2,
    MOTTLE_BASE ** 2,
    1,
  );
  const sourceNode = texture(sourceTarget.texture);
  const steps = [
    {
      target: sourceTarget,
      material: createMaterial(grainPass(flatColor, MOTTLE_GRAIN)),
    },
    { target: tensorTarget, material: createMaterial(tensorPass(sourceNode)) },
    {
      target: outputTarget,
      material: createMaterial(
        kuwaharaPass(
          sourceNode,
          blurredTensor(tensorTarget.texture, MOTTLE_SIZE, 4, 2.33),
          KUWAHARA_RADIUS,
        ),
      ),
    },
  ];
  const quad = new THREE.QuadMesh(steps[0].material);

  const bake = () =>
    withBakeState(renderer, () => {
      for (const { target, material } of steps) {
        quad.material = material;
        renderer.setRenderTarget(target);
        quad.render(renderer);
      }
    });

  const dispose = () => {
    for (const { target, material } of steps) {
      target.dispose();
      material.dispose();
    }
  };

  return { texture: outputTarget.texture, bake, dispose };
}
