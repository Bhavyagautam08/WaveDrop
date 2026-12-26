import { DURATION_MS, encode } from "./protocol";
import type { ScanLine } from "./decoder";

export type Frame = { name: string; url: string; pixels: Uint8ClampedArray };
type Events = {
  status: (label: "Listening" | "Receiving" | "Sending") => void;
  line: (line: ScanLine) => void;
  progress: (value: number) => void;
  meter: (samples: Float32Array) => void;
  end: (error?: string) => void;
};

// Own the lifetime of a single transfer, including mic permission and delayed callbacks.
export class Session {
  private context?: AudioContext;
  private stream?: MediaStream;
  private worker?: Worker;
  private stopped = false;
  private frame = 0;
  private timeout = 0;

  constructor(private events: Events) {}

  stop = () => {
    this.stopped = true;
    cancelAnimationFrame(this.frame);
    clearTimeout(this.timeout);
    this.worker?.terminate();
    this.stream?.getTracks().forEach((track) => track.stop());
    void this.context?.close().catch(() => {});
  };
  private finish = (error?: string) => {
    if (this.stopped) return;
    this.stop();
    this.events.end(error);
  };
  private async startContext() {
    const context = new AudioContext();
    this.context = context;
    await context.resume();
    return context;
  }

  async play(image: Frame) {
    try {
      const context = await this.startContext();
      if (this.stopped) return;
      const pcm = encode(image.pixels, 48000);
      const audio = context.createBuffer(1, pcm.length, 48000);
      audio.copyToChannel(pcm, 0);
      const source = context.createBufferSource();
      source.buffer = audio;
      source.connect(context.destination);
      const start = context.currentTime;
      source.onended = () => this.finish();
      source.start();
      this.events.status("Sending");
      const tick = () => {
        if (this.stopped) return;
        this.events.progress(
          Math.min(1, ((context.currentTime - start) * 1000) / DURATION_MS),
        );
        this.frame = requestAnimationFrame(tick);
      };
      tick();
    } catch (e) {
      this.finish((e as Error).message);
    }
  }

  async listen(file?: File) {
    try {
      const worker = new Worker(
        new URL("./receiver.worker.ts", import.meta.url),
        { type: "module" },
      );
      this.worker = worker;
      worker.onerror = () =>
        this.finish(
          "Could not start the decoder. Reload WaveDrop and try again.",
        );
      worker.onmessage = ({ data }) => {
        if (this.stopped) return;
        if (data.line) this.events.line(data.line);
        if (data.locked) {
          this.events.status("Receiving");
          clearTimeout(this.timeout);
          this.timeout = window.setTimeout(
            () => this.finish("Signal interrupted. Play the photo again."),
            DURATION_MS + 10000,
          );
        }
        if (data.done || data.error) this.finish(data.error);
      };
      if (file) {
        if (file.size > 48 * 1024 * 1024)
          throw new Error("Choose a WAV file under 48 MB.");
        const buffer = await file.arrayBuffer();
        if (!this.stopped) worker.postMessage({ file: buffer }, [buffer]);
        return;
      }
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia)
        throw new Error(
          "Microphone access needs HTTPS or localhost. You can also import a WAV.",
        );
      const context = await this.startContext();
      if (this.stopped) return;
      await context.audioWorklet.addModule("/capture.js");
      if (this.stopped) return;
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
          channelCount: 1,
        },
      });
      if (this.stopped) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      this.stream = stream;
      stream.getAudioTracks()[0].onended = () =>
        this.finish("Microphone disconnected.");
      await context.resume();
      if (this.stopped) return;
      const input = context.createMediaStreamSource(stream);
      const capture = new AudioWorkletNode(context, "capture");
      worker.postMessage({ rate: context.sampleRate });
      capture.port.onmessage = ({ data }) => {
        if (this.stopped) return;
        this.events.meter(data);
        worker.postMessage(data, [data.buffer]);
      };
      input.connect(capture).connect(context.destination);
      this.events.status("Listening");
      this.timeout = window.setTimeout(
        () =>
          this.finish(
            "Listening timed out. Start the receiver and play the signal again.",
          ),
        180000,
      );
    } catch (e) {
      this.finish(
        (e as Error).name === "NotAllowedError"
          ? "Allow microphone access in your browser, then try again."
          : (e as Error).message,
      );
    }
  }
}
