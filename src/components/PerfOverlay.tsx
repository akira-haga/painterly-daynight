import { useState } from "react";
import { usePerfSnapshot, type PerfSnapshot } from "../lib/perf-monitor";

const formatMs = (ms: number | null) => (ms === null ? "n/a" : ms.toFixed(1));

const toReport = (s: PerfSnapshot) =>
  [
    `GPU median ${formatMs(s.gpuMedian)}ms / p95 ${formatMs(s.gpuP95)}ms`,
    `${s.fps.toFixed(0)}fps`,
    s.backend,
    `${s.width}x${s.height} (DPR ${s.devicePixelRatio})`,
    `quality ${s.quality}`,
    navigator.userAgent,
  ].join(" | ");

export function PerfOverlay() {
  const snapshot = usePerfSnapshot();
  const [copied, setCopied] = useState(false);

  if (!snapshot) return null;

  const copy = async () => {
    await navigator.clipboard.writeText(toReport(snapshot));
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="fixed top-2 left-2 rounded bg-black/70 p-2 font-mono text-xs leading-5 text-white">
      <div>
        GPU {formatMs(snapshot.gpuMedian)}ms
        <span className="text-white/60">
          {" "}
          (p95 {formatMs(snapshot.gpuP95)})
        </span>
      </div>
      <div>{snapshot.fps.toFixed(0)} fps</div>
      <div className="text-white/60">
        {snapshot.backend} · {snapshot.width}x{snapshot.height} · DPR{" "}
        {snapshot.devicePixelRatio} · {snapshot.quality}
      </div>
      <button
        type="button"
        onClick={copy}
        className="mt-1 rounded bg-white/15 px-2 hover:bg-white/25"
      >
        {copied ? "copied" : "copy"}
      </button>
    </div>
  );
}
