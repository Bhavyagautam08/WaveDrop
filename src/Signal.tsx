import { useMemo } from "react";
import { type Frame } from "./audio/session";
import {
  DURATION_MS,
  LEADER_MS,
  ROW_MS,
  WIDTH,
  CHANNEL_MS,
  SYNC_MS,
  PORCH_MS,
} from "./audio/protocol";

const COUNT = 108;
export function levels(data: Float32Array) {
  return Array.from({ length: COUNT }, (_, x) => {
    let peak = 0;
    const step = Math.floor(data.length / COUNT);
    for (let i = 0; i < step; i++)
      peak = Math.max(peak, Math.abs(data[x * step + i]));
    return Math.min(1, peak * 3);
  });
}

// Show a small slice of the outgoing tone sequence, with bar height proportional
// to the channel value. On mic input the bars show the latest sample peaks.
export function Signal({
  frame,
  progress,
  meter,
  receiving,
}: {
  frame?: Frame;
  progress: number;
  meter: number[];
  receiving: boolean;
}) {
  const offset = progress * DURATION_MS - LEADER_MS;
  const row = Math.max(0, Math.floor(offset / ROW_MS));
  const index = Math.max(
    0,
    Math.floor(((offset % ROW_MS) - SYNC_MS - PORCH_MS) / CHANNEL_MS),
  );
  const bars = useMemo(() => {
    if (!frame) return [];
    const total = frame.pixels.length / 4;
    return Array.from({ length: COUNT }, (_, i) => {
      const pixel =
        progress === 0
          ? Math.floor(
              (0.47 + 0.44 * Math.sin(i * 0.124) + 0.036 * Math.sin(i * 0.82)) *
                total,
            )
          : (row * WIDTH + Math.floor((index + i) / 3)) % total;
      const value = frame.pixels[pixel * 4 + ((index + i) % 3)] / 255;
      return (
        (0.11 + value * 0.9) *
        (0.79 + 0.21 * Math.cos(i * 1.82)) *
        Math.pow(Math.sin(((i + 0.5) * Math.PI) / COUNT), 0.48)
      );
    });
  }, [frame, index, row, progress === 0]);
  return (
    <div className="visual" aria-hidden="true">
      <svg viewBox="0 0 432 100" preserveAspectRatio="none">
        {Array.from({ length: COUNT }, (_, i) => {
          const h = Math.max(1.3, 44 * ((receiving ? meter : bars)[i] ?? 0));
          return (
            <path
              key={i}
              d={"M" + (4 * i + 2) + " " + (50 - h) + "v" + h * 2}
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
          );
        })}
      </svg>
      <div className="track">
        <span style={{ width: progress * 100 + "%" }} />
      </div>
    </div>
  );
}
