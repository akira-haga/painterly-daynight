import { vec2 } from "three/tsl";
import * as THREE from "three/webgpu";

export const whiteNoise = (point: THREE.Node<"vec2">) =>
  point.dot(vec2(12.9898, 78.233)).sin().mul(43758.5453).fract();

// Noise cells per tile of the baked noise texture.
export const NOISE_PERIOD = 16;
// Largest value 3 octaves can reach (1 + 0.5 + 0.25), stored as 0–1.
export const NOISE_RANGE = 1.75;

export const sampleNoise = (
  noiseNode: THREE.TextureNode,
  point: THREE.Node<"vec2">,
) =>
  noiseNode
    .sample(point.div(NOISE_PERIOD))
    .rgb.sub(0.5)
    .mul(NOISE_RANGE * 2);
