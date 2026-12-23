import { Fn, screenUV, texture, vec2, vec4 } from "three/tsl";
import * as THREE from "three/webgpu";

const gaussianWeights = (radius: number, sigma: number) =>
  Array.from({ length: radius * 2 + 1 }, (_, index) => {
    const offset = index - radius;
    return { offset, weight: Math.exp(-(offset ** 2) / (2 * sigma ** 2)) };
  });

export const blurredTensor = (
  tensorTexture: THREE.Texture,
  size: number,
  radius = 2,
  sigma = 1.5,
) =>
  Fn(() => {
    const blurWeights = gaussianWeights(radius, sigma);
    const tensorNode = texture(tensorTexture);
    const sum = vec4(0).toVar();
    let total = 0;
    for (const x of blurWeights) {
      for (const y of blurWeights) {
        const weight = x.weight * y.weight;
        const offset = vec2(x.offset, y.offset).div(size);
        sum.addAssign(tensorNode.sample(screenUV.add(offset)).mul(weight));
        total += weight;
      }
    }
    return sum.div(total);
  })();

// Runs offscreen draws on a transparent clear, then restores the renderer.
export function withBakeState(
  renderer: THREE.WebGPURenderer,
  draw: () => void,
) {
  const target = renderer.getRenderTarget();
  const autoClear = renderer.autoClear;
  const clearColor = renderer.getClearColor(new THREE.Color());
  const clearAlpha = renderer.getClearAlpha();
  renderer.autoClear = true;
  renderer.setClearColor(0x000000, 0);
  try {
    draw();
  } finally {
    renderer.setRenderTarget(target);
    renderer.setClearColor(clearColor, clearAlpha);
    renderer.autoClear = autoClear;
  }
}
