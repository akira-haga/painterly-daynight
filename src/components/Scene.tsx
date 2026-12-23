import { useFrame, useThree } from "@react-three/fiber";
import { useTexture } from "@react-three/drei";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { pass, rtt } from "three/tsl";
import * as THREE from "three/webgpu";
import { gaussianBlur } from "three/addons/tsl/display/GaussianBlurNode.js";
import { brushPass, type BrushNode } from "../effects/BrushNode";
import { grainPass, type GrainNode } from "../effects/GrainNode";
import { mottlePass, type MottleNode } from "../effects/MottleNode";
import { tensorPass } from "../effects/TensorNode";
import { kuwaharaPass, type KuwaharaNode } from "../effects/KuwaharaNode";
import { outlinePass, type OutlineNode } from "../effects/OutlineNode";
import { finalPass, type FinalNode } from "../effects/FinalNode";
import { createQualityProbe } from "../lib/auto-quality";
import { createMottleTexture } from "../lib/mottle-texture";
import { createNoiseTexture } from "../lib/noise-texture";
import { createPerfMonitor, DEBUG, publishPerf } from "../lib/perf-monitor";
import { requestFrames, stopFrames } from "../lib/render-ticker";
import { useKuwaharaControls, useSceneControls } from "./scene-controls";
import { Model } from "./Model";

const BRUSH_FPS = 20;
const PROBE_FPS = 12;
const DEBUG_FPS = 60;
const DEBUG_PUBLISH_MS = 500;

export type AutoLowInfo = { ms: number; restore: () => void };

export function Scene({
  onAutoLow,
  onReady,
}: {
  onAutoLow?: (info: AutoLowInfo) => void;
  onReady?: () => void;
}) {
  const gl = useThree((s) => s.gl) as unknown as THREE.WebGPURenderer;
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const invalidate = useThree((s) => s.invalidate);

  // https://unsplash.com/photos/vS3idIiYxX0
  const paperTexture = useTexture("/textures/paper.jpg", (loaded) => {
    loaded.colorSpace = THREE.NoColorSpace;
    loaded.wrapS = THREE.RepeatWrapping;
    loaded.wrapT = THREE.RepeatWrapping;
  });

  const { mode, textureRadius, textureGrain } = useKuwaharaControls();
  const isScreenKuwahara = mode === "screen";

  const mottle = useMemo(() => createMottleTexture(gl), [gl]);
  useLayoutEffect(() => {
    mottle.bake();
    return () => mottle.dispose();
  }, [mottle]);

  const noise = useMemo(() => createNoiseTexture(gl), [gl]);
  useLayoutEffect(() => {
    noise.bake();
    return () => noise.dispose();
  }, [noise]);

  const sceneNodes = useMemo(() => {
    const scenePass = pass(scene, camera);
    const color = scenePass.getTextureNode("output");
    const depth = scenePass.getTextureNode("depth");
    const brushNode = brushPass(color) as unknown as BrushNode;

    const createScreenKuwahara = () => {
      const grainNode = grainPass(brushNode) as unknown as GrainNode;
      const grainedColor = rtt(grainNode, null, null, {
        minFilter: THREE.NearestFilter,
        magFilter: THREE.NearestFilter,
      });
      const tensorNode = gaussianBlur(tensorPass(grainedColor), 1, 2);
      const kuwaharaNode = kuwaharaPass(
        grainedColor,
        tensorNode,
      ) as unknown as KuwaharaNode;
      const kuwaharaTexture = rtt(kuwaharaNode);
      return { grainNode, tensorNode, kuwaharaNode, kuwaharaTexture };
    };
    const screenKuwahara = isScreenKuwahara ? createScreenKuwahara() : null;

    const mottleNode = isScreenKuwahara
      ? null
      : (mottlePass(brushNode, mottle.texture) as unknown as MottleNode);

    const outlineNode = outlinePass(
      screenKuwahara?.kuwaharaTexture ?? rtt(mottleNode!),
      depth,
      camera as THREE.PerspectiveCamera,
      paperTexture,
      noise.texture,
    ) as unknown as OutlineNode;
    const finalNode = finalPass(
      outlineNode,
      paperTexture,
    ) as unknown as FinalNode;
    const renderPipeline = new THREE.RenderPipeline(gl, finalNode);
    renderPipeline.outputColorTransform = false;
    return {
      renderPipeline,
      brushNode,
      screenKuwahara,
      mottleNode,
      outlineNode,
      finalNode,
    };
  }, [gl, scene, camera, paperTexture, isScreenKuwahara, mottle, noise]);
  const { renderPipeline, brushNode } = sceneNodes;

  const { brushEnabled, quality, setControls } = useSceneControls(
    sceneNodes,
    invalidate,
  );
  const lowQuality = quality === "low";
  const isMeasuring = quality === "auto";
  const hasDrawn = useRef(false);

  const lightmapFilter = useMemo(
    () =>
      isScreenKuwahara ? null : { radius: textureRadius, grain: textureGrain },
    [isScreenKuwahara, textureRadius, textureGrain],
  );

  useEffect(() => {
    if (!new URLSearchParams(location.search).has("low")) return;
    setControls({ quality: "low" });
    onAutoLow?.({ ms: 0, restore: () => setControls({ quality: "normal" }) });
  }, [setControls, onAutoLow]);

  const probe = useMemo(
    () =>
      createQualityProbe(gl, (level, ms) => {
        if (ms > 0) {
          console.warn(`auto-quality: GPU ${ms.toFixed(1)}ms/frame → ${level}`);
        }
        setControls({ quality: level });
        if (level === "low") {
          onAutoLow?.({
            ms,
            restore: () => setControls({ quality: "normal" }),
          });
        }
      }),
    [gl, setControls, onAutoLow],
  );

  const perfMonitor = useMemo(
    () => (DEBUG ? createPerfMonitor(gl) : null),
    [gl],
  );

  useEffect(() => {
    if (!perfMonitor) return;
    requestFrames("debug", DEBUG_FPS, invalidate);
    const isWebGL = (gl.backend as unknown as { isWebGLBackend?: boolean })
      .isWebGLBackend;
    const timer = window.setInterval(() => {
      publishPerf({
        ...perfMonitor.stats(),
        backend: isWebGL ? "WebGL2" : "WebGPU",
        width: gl.domElement.width,
        height: gl.domElement.height,
        devicePixelRatio: window.devicePixelRatio,
        quality,
      });
    }, DEBUG_PUBLISH_MS);
    return () => {
      clearInterval(timer);
      stopFrames("debug");
    };
  }, [gl, perfMonitor, quality, invalidate]);

  useEffect(() => {
    if (!isMeasuring) return;
    requestFrames("probe", PROBE_FPS, invalidate);
    return () => stopFrames("probe");
  }, [isMeasuring, invalidate]);

  useEffect(() => {
    if (!brushEnabled || lowQuality) return;
    const canvas = gl.domElement;
    const trail = brushNode.trail;
    const minStep = 0.012;

    const pushPoint = (x: number, y: number, time: number) => {
      const recycled = trail.pop()!;
      recycled.set(x, y, time);
      trail.unshift(recycled);
    };

    const onMove = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const x = (event.clientX - rect.left) / rect.height;
      const y = (event.clientY - rect.top) / rect.height;
      const head = trail[0];
      if (head.z > 0 && Math.hypot(x - head.x, y - head.y) < minStep) return;
      pushPoint(x, y, performance.now() / 1000);
      requestFrames("brush", BRUSH_FPS, invalidate, brushNode.lifetime.value);
    };

    const onLeave = () => pushPoint(0, 0, -1);

    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerleave", onLeave);
    return () => {
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerleave", onLeave);
      stopFrames("brush");
    };
  }, [gl, brushNode, brushEnabled, lowQuality, invalidate]);

  useFrame(() => {
    const render = perfMonitor
      ? () => perfMonitor.measure(() => renderPipeline.render())
      : () => renderPipeline.render();
    if (isMeasuring) probe(render);
    else render();
    if (!hasDrawn.current) {
      hasDrawn.current = true;
      onReady?.();
    }
  }, 1);

  return <Model filter={lightmapFilter} />;
}
