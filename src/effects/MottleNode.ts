import {
  Fn,
  nodeObject,
  screenSize,
  screenUV,
  texture,
  uniform,
  vec4,
} from "three/tsl";
import * as THREE from "three/webgpu";

export const MOTTLE_SIZE = 512;
// Display-space gray and grain amount the mottle texture is baked with.
export const MOTTLE_BASE = 0.5;
export const MOTTLE_GRAIN = 0.06;
// Tuned so the background matches the screen-space filter.
const MOTTLE_GAIN = 1.3;

export class MottleNode extends THREE.Node<"vec4"> {
  colorNode: THREE.Node<"vec4">;
  mottleNode: THREE.TextureNode;
  amount: THREE.UniformNode<"float", number>;

  constructor(
    colorNode: THREE.Node<"vec4">,
    mottleTexture: THREE.Texture,
    amount = MOTTLE_GRAIN,
  ) {
    super("vec4");
    this.colorNode = colorNode;
    this.mottleNode = texture(mottleTexture);
    this.amount = uniform(amount);
  }

  setup() {
    return Fn(() => {
      const mottleUv = screenUV.mul(screenSize).div(MOTTLE_SIZE);
      const mottle = this.mottleNode
        .sample(mottleUv)
        .rgb.max(0)
        .sqrt()
        .sub(MOTTLE_BASE)
        .mul(this.amount.mul(MOTTLE_GAIN / MOTTLE_GRAIN));

      const displayColor = this.colorNode.rgb.max(0).sqrt();
      const mottled = displayColor.add(mottle).max(0);
      return vec4(mottled.mul(mottled), 1);
    })();
  }
}

export const mottlePass = (
  colorNode: THREE.Node<"vec4">,
  mottleTexture: THREE.Texture,
  amount = MOTTLE_GRAIN,
) => nodeObject(new MottleNode(colorNode, mottleTexture, amount));
