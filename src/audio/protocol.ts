// WaveDrop RGB v2. Durations are in milliseconds. The frames carry no file metadata.
export const WIDTH = 96;
export const HEIGHT = 72;
export const CHANNEL_MS = 5.5;
export const SYNC_MS = 12;
export const PORCH_MS = 8;
export const ROW_MS = SYNC_MS + PORCH_MS + WIDTH * 3 * CHANNEL_MS;
export const TAIL_MS = 120;
export const LOW = 1500;
export const HIGH = 2300;
export const SYNC = 1100;
export const PORCH = 2600;
export const CENTER = 1900;
// A warm-up, two calibration tones, sync and a final reference tone.
export const LEADER = [
  [CENTER, 100],
  [LOW, 100],
  [HIGH, 100],
  [SYNC, 150],
  [CENTER, 150],
] as const;
export const LEADER_MS = LEADER.reduce((sum, [, ms]) => sum + ms, 0);
export const FRAME_MS = LEADER_MS + HEIGHT * ROW_MS;
export const DURATION_MS = FRAME_MS + TAIL_MS;

export function toHz(value: number) {
  return LOW + (value * (HIGH - LOW)) / 255;
}

export function toByte(hz: number) {
  return Math.min(
    255,
    Math.max(0, Math.round(((hz - LOW) * 255) / (HIGH - LOW))),
  );
}

export function checkRate(rate: number) {
  if (!Number.isInteger(rate) || rate < 16000 || rate > 96000)
    throw new Error("Use a sample rate between 16 and 96 kHz.");
}

// Input is the row-major RGBA layout of an opaque canvas. Alpha never goes on air.
export function encode(rgba: Uint8ClampedArray, rate = 48000) {
  checkRate(rate);
  if (rgba.length !== WIDTH * HEIGHT * 4)
    throw new Error("Unexpected image dimensions.");
  const pcm = new Float32Array(Math.round((rate * DURATION_MS) / 1000));
  let phase = 0;
  let time = 0;
  let cursor = 0;
  function tone(hz: number, ms: number) {
    // Round absolute boundaries so fractional samples at 44.1 kHz never accumulate.
    time += ms;
    const end = Math.round((time * rate) / 1000);
    const step = (2 * Math.PI * hz) / rate;
    while (cursor < end) {
      pcm[cursor++] = 0.55 * Math.sin(phase);
      phase += step;
      if (phase > 2 * Math.PI) phase -= 2 * Math.PI;
    }
  }
  for (const [hz, ms] of LEADER) tone(hz, ms);
  let pixel = 0;
  for (let row = 0; row < HEIGHT; row++) {
    tone(SYNC, SYNC_MS);
    tone(PORCH, PORCH_MS);
    for (let x = 0; x < WIDTH; x++) {
      tone(toHz(rgba[pixel]), CHANNEL_MS); // red
      tone(toHz(rgba[pixel + 1]), CHANNEL_MS); // green
      tone(toHz(rgba[pixel + 2]), CHANNEL_MS); // blue
      pixel += 4;
    }
  }
  const ramp = Math.round(rate * 0.005);
  for (let i = 0; i < ramp; i++) pcm[i] *= i / ramp;
  return pcm;
}
