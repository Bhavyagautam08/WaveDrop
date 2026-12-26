import { checkRate, DURATION_MS } from "./protocol.ts";

// PCM16 mono, little endian. The WAV contains the same samples sent to the speaker.
export function writeWav(pcm: Float32Array, rate: number) {
  checkRate(rate);
  const data = new ArrayBuffer(44 + pcm.length * 2);
  const view = new DataView(data);
  function label(at: number, text: string) {
    for (let i = 0; i < text.length; i++)
      view.setUint8(at + i, text.charCodeAt(i));
  }
  label(0, "RIFF");
  view.setUint32(4, data.byteLength - 8, true);
  label(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  label(36, "data");
  view.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++)
    view.setInt16(
      44 + i * 2,
      Math.round(Math.max(-1, Math.min(1, pcm[i])) * 32767),
      true,
    );
  return data;
}

export function readWav(buffer: ArrayBuffer) {
  const view = new DataView(buffer);
  const label = (offset: number) =>
    String.fromCharCode(...new Uint8Array(buffer, offset, 4));
  if (buffer.byteLength < 44 || label(0) !== "RIFF" || label(8) !== "WAVE")
    throw new Error("Choose a WaveDrop WAV recording.");
  let rate = 0;
  let channels = 0;
  for (let at = 12; at + 8 <= buffer.byteLength;) {
    const tag = label(at);
    const size = view.getUint32(at + 4, true);
    at += 8;
    if (at + size > buffer.byteLength)
      throw new Error("The WAV file is truncated.");
    if (tag === "fmt ") {
      if (
        size < 16 ||
        view.getUint16(at, true) !== 1 ||
        view.getUint16(at + 14, true) !== 16
      )
        throw new Error("Choose a 16-bit PCM WAV file.");
      channels = view.getUint16(at + 2, true);
      rate = view.getUint32(at + 4, true);
      checkRate(rate);
      if (![1, 2].includes(channels))
        throw new Error("Use mono or stereo audio.");
    }
    if (tag === "data" && rate) {
      const frames = Math.floor(size / (channels * 2));
      // Leave room for starting the recorder before the 116-second scan.
      if (frames > rate * (Math.ceil(DURATION_MS / 1000) + 30))
        throw new Error(
          "Choose a recording with at most 30 seconds of extra audio.",
        );
      const pcm = new Float32Array(frames);
      for (let i = 0; i < frames; i++) {
        const offset = at + i * 2 * channels;
        pcm[i] = view.getInt16(offset, true) / 32768;
        if (channels === 2)
          pcm[i] = (pcm[i] + view.getInt16(offset + 2, true) / 32768) / 2;
      }
      return { pcm, rate };
    }
    at += size + (size % 2);
  }
  throw new Error("Could not find PCM data in the recording.");
}
