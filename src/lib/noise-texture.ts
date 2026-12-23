import {
  float,
  Fn,
  mx_fractal_noise_float,
  mx_fractal_noise_vec3,
  smoothstep,
  screenUV,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import * as THREE from "three/webgpu";
import { NOISE_PERIOD, NOISE_RANGE } from "../effects/noise";
import { withBakeState } from "./bake-utils";

const NOISE_SIZE = 512;

const fractalNoise = (point: THREE.Node<"vec2">) => {
  const position = vec3(point, 0);
  return vec3(
    mx_fractal_noise_vec3(position, 3, 2, 0.5, 1).xy,
    mx_fractal_noise_float(position, 3, 2, 0.5, 1),
  );
};

// Fades the last noise cell before each edge into the cell before the opposite
// edge so the texture tiles. Dividing by the weights' length keeps the contrast.
const tileableNoise = Fn(() => {
  const point = screenUV.mul(NOISE_PERIOD).toVar();
  const fade = smoothstep(NOISE_PERIOD - 1, NOISE_PERIOD, point).toVar();
  const sum = vec3(0).toVar();
  const weightSquares = float(0).toVar();
  for (const x of [0, 1]) {
    for (const y of [0, 1]) {
      const weightX = x === 1 ? fade.x : fade.x.oneMinus();
      const weightY = y === 1 ? fade.y : fade.y.oneMinus();
      const weight = weightX.mul(weightY).toVar();
      const shifted = point.sub(vec2(x, y).mul(NOISE_PERIOD));
      sum.addAssign(fractalNoise(shifted).mul(weight));
      weightSquares.addAssign(weight.mul(weight));
    }
  }
  const noise = sum.div(weightSquares.sqrt());
  return vec4(noise.div(NOISE_RANGE * 2).add(0.5), 1);
});

// The outline's fractal noise, drawn once so each frame only samples it.
// rg: line wobble, b: line break-up. Read it with sampleNoise.
export function createNoiseTexture(renderer: THREE.WebGPURenderer) {
  const target = new THREE.RenderTarget(NOISE_SIZE, NOISE_SIZE, {
    depthBuffer: false,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
  });
  const material = new THREE.NodeMaterial();
  material.fragmentNode = tileableNoise();
  const quad = new THREE.QuadMesh(material);

  const bake = () =>
    withBakeState(renderer, () => {
      renderer.setRenderTarget(target);
      quad.render(renderer);
    });

  const dispose = () => {
    target.dispose();
    material.dispose();
  };

  return { texture: target.texture, bake, dispose };
}
