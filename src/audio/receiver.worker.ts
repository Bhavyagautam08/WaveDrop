import { Decoder } from "./decoder";
import { readWav } from "./wav";

let decoder: Decoder;
const receiver = (rate: number) =>
  new Decoder(rate, (line) => self.postMessage({ line }));
self.onmessage = ({ data }) => {
  try {
    if (data.file) {
      const { pcm, rate } = readWav(data.file);
      decoder = receiver(rate);
      decoder.push(pcm);
      if (!decoder.complete)
        throw new Error(
          "No complete WaveDrop RGB v2 signal found. Use a WAV from the updated sender.",
        );
    } else if (data.rate) {
      decoder = receiver(data.rate);
    } else {
      const locked = decoder.locked;
      decoder.push(data);
      if (!locked && decoder.locked) self.postMessage({ locked: true });
    }
    if (decoder.complete) self.postMessage({ done: true });
  } catch (error) {
    self.postMessage({ error: (error as Error).message });
  }
};
