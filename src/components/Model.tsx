import { useGLTF, useTexture } from "@react-three/drei";
import { useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo } from "react";
import * as THREE from "three/webgpu";
import { createLightmapKuwahara } from "../lib/lightmap-kuwahara";

export type LightmapFilter = { radius: number; grain: number };

function useFilteredLightmap(
  geometry: THREE.BufferGeometry,
  lightmap: THREE.Texture,
  filter: LightmapFilter | null,
) {
  const gl = useThree((s) => s.gl) as unknown as THREE.WebGPURenderer;
  const invalidate = useThree((s) => s.invalidate);
  const enabled = filter !== null;

  const filtered = useMemo(
    () => (enabled ? createLightmapKuwahara(gl, geometry, lightmap) : null),
    [gl, geometry, lightmap, enabled],
  );
  useEffect(() => () => filtered?.dispose(), [filtered]);

  useLayoutEffect(() => {
    if (!filtered || !filter) return;
    filtered.bake(filter.radius, filter.grain);
    invalidate();
  }, [filtered, filter, invalidate]);

  return filtered?.texture ?? lightmap;
}

export function Model({ filter }: { filter: LightmapFilter | null }) {
  const { nodes } = useGLTF("/models/Models.glb");
  const baked = nodes.baked as THREE.Mesh;

  const bakedTexture = useTexture("/textures/Lantern_Bake.png", (loaded) => {
    loaded.flipY = false;
    loaded.colorSpace = THREE.SRGBColorSpace;
  });
  // Must stay below useTexture and in the same component: the filter uploads
  // the lightmap, so the texture settings above have to be applied first.
  const lightmap = useFilteredLightmap(baked.geometry, bakedTexture, filter);

  return (
    <group position={[0, -1.8, 0]}>
      <mesh
        geometry={baked.geometry}
        position={baked.position}
        quaternion={baked.quaternion}
        scale={baked.scale}
      >
        <meshBasicMaterial key={lightmap.uuid} map={lightmap} />
      </mesh>
    </group>
  );
}
