import * as THREE from "three/webgpu";
import {
  Fn,
  mix,
  nodeObject,
  screenSize,
  screenUV,
  step,
  vec2,
  vec4,
} from "three/tsl";

export class TensorNode extends THREE.Node {
  inputNode: THREE.TextureNode;
  masked: boolean;

  constructor(inputNode: THREE.TextureNode, masked = false) {
    super("vec4");
    this.inputNode = inputNode;
    this.masked = masked;
  }

  setup() {
    return Fn(() => {
      const texel = vec2(1).div(screenSize);
      const center = this.inputNode.sample(screenUV).toVar();
      const sampleAt = (dx: number, dy: number) => {
        const color = this.inputNode.sample(
          screenUV.add(vec2(dx, -dy).mul(texel)),
        );
        // Treat uncovered texels as flat so mask borders are not edges.
        return this.masked
          ? mix(center.rgb, color.rgb, step(0.999, color.a.min(center.a)))
          : color.rgb;
      };

      const tx0y0 = sampleAt(-1, -1);
      const tx0y1 = sampleAt(-1, 0);
      const tx0y2 = sampleAt(-1, 1);
      const tx1y0 = sampleAt(0, -1);
      const tx1y2 = sampleAt(0, 1);
      const tx2y0 = sampleAt(1, -1);
      const tx2y1 = sampleAt(1, 0);
      const tx2y2 = sampleAt(1, 1);

      const sx = tx0y0
        .negate()
        .sub(tx0y1.mul(2))
        .sub(tx0y2)
        .add(tx2y0)
        .add(tx2y1.mul(2))
        .add(tx2y2);

      const sy = tx0y0
        .negate()
        .sub(tx1y0.mul(2))
        .sub(tx2y0)
        .add(tx0y2)
        .add(tx1y2.mul(2))
        .add(tx2y2);

      return vec4(sx.dot(sx), sy.dot(sy), sx.dot(sy), 1);
    })();
  }
}

export const tensorPass = (node: THREE.TextureNode, masked = false) =>
  nodeObject(new TensorNode(node, masked));
