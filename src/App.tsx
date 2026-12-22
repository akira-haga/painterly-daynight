import {
  Canvas,
  extend,
  type Catalogue,
  type ThreeToJSXElements,
} from "@react-three/fiber";
import * as THREE from "three/webgpu";

declare module "@react-three/fiber" {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface ThreeElements extends ThreeToJSXElements<typeof THREE> {}
}

extend(THREE as unknown as Catalogue);

function App() {
  return (
    <div className="h-dvh w-full">
      <Canvas
        flat
        frameloop="demand"
        dpr={[1, 1]}
        gl={async (props) => {
          const forceWebGL = new URLSearchParams(location.search).has("webgl");
          const renderer = new THREE.WebGPURenderer({
            ...(props as THREE.WebGPURendererParameters),
            forceWebGL,
          });
          await renderer.init();
          return renderer;
        }}
      >
        <color attach="background" args={["#14161f"]} />
      </Canvas>
    </div>
  );
}

export default App;
