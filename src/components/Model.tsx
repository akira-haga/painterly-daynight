import { useGLTF, useTexture } from "@react-three/drei";
import * as THREE from "three/webgpu";

export function Model() {
  const { nodes } = useGLTF("/models/Models.glb");
  const baked = nodes.baked as THREE.Mesh;

  const bakedTexture = useTexture("/textures/Lantern_Bake.png", (loaded) => {
    loaded.flipY = false;
    loaded.colorSpace = THREE.SRGBColorSpace;
  });

  return (
    <group position={[0, -1.8, 0]}>
      <mesh
        geometry={baked.geometry}
        position={baked.position}
        quaternion={baked.quaternion}
        scale={baked.scale}
      >
        <meshBasicMaterial map={bakedTexture} />
      </mesh>
    </group>
  );
}
