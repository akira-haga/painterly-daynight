import * as THREE from "three/webgpu";

const WARMUP_FRAMES = 8;
const SAMPLE_FRAMES = 30;
const GIVE_UP_FRAMES = 20;
const LOW_FRAME_MS = 60;

export const LOW_KUWAHARA_SCALE = 0.625;

export type QualityLevel = "normal" | "low";

export function createQualityProbe(
  renderer: THREE.WebGPURenderer,
  onResult: (level: QualityLevel, medianMs: number) => void,
) {
  const samples: number[] = [];
  let frames = 0;
  let pending = false;
  let verdict: [QualityLevel, number] | null = null;
  const timer = new THREE.GPUTimer(renderer);

  const finish = (level: QualityLevel, medianMs: number) => {
    verdict = [level, medianMs];
    onResult(level, medianMs);
  };

  return (render: () => void) => {
    if (verdict) {
      render();
      onResult(...verdict);
      return;
    }
    frames++;
    if (pending) {
      render();
      return;
    }

    pending = true;
    timer.begin();
    render();

    timer.end().then(
      (result) => {
        pending = false;
        const frameMs = result?.delta ?? 0;

        if (frames > WARMUP_FRAMES && frameMs > 0) {
          samples.push(frameMs);
        }

        if (samples.length === 0 && frames > WARMUP_FRAMES + GIVE_UP_FRAMES) {
          console.warn("auto-quality: no GPU timestamps, keeping full quality");
          finish("normal", 0);
          return;
        }

        if (samples.length >= SAMPLE_FRAMES) {
          const sorted = [...samples].sort((a, b) => a - b);
          const medianMs = sorted[Math.floor(sorted.length / 2)];
          finish(medianMs > LOW_FRAME_MS ? "low" : "normal", medianMs);
        }
      },
      () => {
        pending = false;
        finish("normal", 0);
      },
    );
  };
}
