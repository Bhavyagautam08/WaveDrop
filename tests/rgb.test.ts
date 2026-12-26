import { expect, test } from "vitest";
import { Decoder } from "../src/audio/decoder";
import {
  encode,
  CHANNEL_MS,
  LEADER_MS,
  SYNC_MS,
  PORCH_MS,
  FRAME_MS,
  TAIL_MS,
  HEIGHT,
  WIDTH,
  toByte,
  toHz,
} from "../src/audio/protocol";
import { readWav, writeWav } from "../src/audio/wav";

const pixels = new Uint8ClampedArray(WIDTH * HEIGHT * 4);
for (let i = 0; i < pixels.length; i += 4) {
  pixels.set([(i * 17) % 256, 255 - ((i * 19) % 256), (i * 23) % 256, 255], i);
}

function receive(data: Float32Array, rate: number) {
  const output = new Uint8ClampedArray(pixels.length);
  const decoder = new Decoder(rate, ({ rgba, y }) =>
    output.set(rgba, y * WIDTH * 4),
  );
  for (let i = 0; i < data.length; i += 2048)
    decoder.push(data.subarray(i, i + 2048));
  expect(decoder.complete).toBe(true);
  let error = 0;
  for (let i = 0; i < pixels.length; i++)
    error += Math.abs(pixels[i] - output[i]);
  return error / (WIDTH * HEIGHT * 3);
}

test("each channel maps independently into the audio band", () => {
  expect([0, 165, 255].map(toHz)).toEqual([
    1500,
    1500 + (165 * 800) / 255,
    2300,
  ]);
  for (let i = 0; i < 256; i++) expect(toByte(toHz(i))).toBe(i);
  expect(CHANNEL_MS).toBe(5.5);
  expect(FRAME_MS + TAIL_MS).toBe(116208);
});

test("the first pixel is red, then green, then blue on the wire", () => {
  const input = pixels.slice();
  input.set([0, 128, 255, 255]);
  const samples = encode(input);
  for (const [index, value] of [0, 128, 255].entries()) {
    const start = (LEADER_MS + SYNC_MS + PORCH_MS + index * CHANNEL_MS) * 48;
    // Derive frequency directly from the recurrence for a sinusoid, independent of Decoder.
    let ratio = 0,
      energy = 0;
    for (let i = start + 1; i < start + CHANNEL_MS * 48 - 1; i++) {
      ratio += samples[i] * (samples[i - 1] + samples[i + 1]);
      energy += samples[i] ** 2;
    }
    expect(
      (48000 * Math.acos(ratio / (2 * energy))) / (2 * Math.PI),
    ).toBeCloseTo(toHz(value), 1);
  }
});

test.each([44100, 48000])(
  "round trip through a WAV with no side channel at %i Hz",
  (rate) => {
    const { pcm, rate: sampleRate } = readWav(
      writeWav(encode(pixels, rate), rate),
    );
    expect(sampleRate).toBe(rate);
    expect(receive(pcm, rate)).toBeLessThan(1.5);
  },
);

test.each([
  [1.0015, 48000],
  [0.9985, 44100],
])(
  "calibrates noise and a 3 ms reflection at playback speed %f and capture rate %i",
  (speed, rate) => {
    const source = encode(pixels);
    const offset = 130203;
    const step = (speed * 48000) / rate;
    const data = new Float32Array(offset + Math.ceil(source.length / step));
    function sample(t: number) {
      const j = Math.floor(t);
      return (source[j] ?? 0) * (1 - (t - j)) + (source[j + 1] ?? 0) * (t - j);
    }
    let seed = 97;
    for (let i = offset; i < data.length; i++) {
      const t = (i - offset) * step;
      seed = (1664525 * seed + 1013904223) >>> 0;
      data[i] =
        sample(t) * 0.3 +
        0.06 * sample(t - 144) +
        0.016 * (seed / 2 ** 32 - 0.5);
    }
    expect(receive(data, rate)).toBeLessThan(1);
  },
);

test("one damaged calibration tone is tolerated but two missing pilots prevent lock", () => {
  const source = encode(pixels);
  source.fill(0, 100 * 48, 200 * 48);
  expect(receive(source, 48000)).toBeLessThan(1);
  source.fill(0, 200 * 48, 300 * 48);
  const decoder = new Decoder(48000, () => {
    throw new Error("unexpected row");
  });
  decoder.push(source.subarray(0, 48000 * 3));
  expect(decoder.locked).toBe(false);
});

test("does not lock onto silence or accept malformed audio", () => {
  const decoder = new Decoder(48000, () => {
    throw new Error("unexpected row");
  });
  decoder.push(new Float32Array(48000 * 5));
  expect(decoder.locked).toBe(false);
  expect(() => readWav(new ArrayBuffer(40))).toThrow();
  expect(() => encode(new Uint8ClampedArray(4))).toThrow();
});

test("a 20 ms audio dropout only affects the interrupted row", () => {
  const data = encode(pixels);
  const drop = 48000 * 10;
  data.copyWithin(drop, drop + 960);
  let affected = 0;
  const decoder = new Decoder(48000, ({ y, rgba }) => {
    if (
      rgba.some(
        (channel, i) => Math.abs(channel - pixels[y * WIDTH * 4 + i]) > 5,
      )
    )
      affected++;
  });
  decoder.push(data);
  expect(decoder.complete).toBe(true);
  expect(affected).toBe(1);
});
