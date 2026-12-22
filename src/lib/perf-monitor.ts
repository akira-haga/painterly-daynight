import { useSyncExternalStore } from "react";
import * as THREE from "three/webgpu";

export const DEBUG = new URLSearchParams(location.search).has("debug");

const WINDOW_SIZE = 120;

export type PerfStats = {
  gpuMedian: number | null;
  gpuP95: number | null;
  fps: number;
};

export type PerfSnapshot = PerfStats & {
  backend: "WebGPU" | "WebGL2";
  width: number;
  height: number;
  devicePixelRatio: number;
  quality: string;
};

const pushSample = (samples: number[], value: number) => {
  samples.push(value);
  if (samples.length > WINDOW_SIZE) samples.shift();
};

const percentile = (samples: number[], p: number) => {
  if (samples.length === 0) return null;
  const sorted = [...samples].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
};

export function createPerfMonitor(renderer: THREE.WebGPURenderer) {
  const timer = new THREE.GPUTimer(renderer);
  const gpuSamples: number[] = [];
  const frameSamples: number[] = [];
  let lastFrame = 0;
  let timerSupported = true;

  const measure = (render: () => void) => {
    const now = performance.now();
    if (lastFrame > 0) pushSample(frameSamples, now - lastFrame);
    lastFrame = now;

    if (!timerSupported) {
      render();
      return;
    }

    timer.begin();
    render();
    timer.end().then(
      (result) => {
        if (result === null) timerSupported = false;
        else if (result.delta > 0) pushSample(gpuSamples, result.delta);
      },
      () => {
        timerSupported = false;
      },
    );
  };

  const stats = (): PerfStats => {
    const frameMedian = percentile(frameSamples, 0.5);
    return {
      gpuMedian: percentile(gpuSamples, 0.5),
      gpuP95: percentile(gpuSamples, 0.95),
      fps: frameMedian ? 1000 / frameMedian : 0,
    };
  };

  return { measure, stats };
}

let snapshot: PerfSnapshot | null = null;
const listeners = new Set<() => void>();

export function publishPerf(next: PerfSnapshot) {
  snapshot = next;
  for (const listener of listeners) listener();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function usePerfSnapshot() {
  return useSyncExternalStore(subscribe, () => snapshot);
}
