import { useEffect, useRef, useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  AudioLines,
  Check,
  CircleHelp,
  Download,
  FileAudio,
  History,
  Image as Picture,
  ImagePlus,
  Info,
  Maximize2,
  Mic,
  Radio,
  Square,
  UserRound,
  Volume2,
  X,
} from "lucide-react";
import { DURATION_MS, HEIGHT, WIDTH, encode } from "./audio/protocol";
import { Session, type Frame } from "./audio/session";
import { writeWav } from "./audio/wav";
import { openImage, saveFile } from "./image";
import { Signal, levels } from "./Signal";
import { Account, Dialog, Guide, TransferHistory } from "./Dialogs";
import { record, useSignedIn, type Mode } from "./history";

function clock(progress: number) {
  const seconds = Math.floor((progress * DURATION_MS) / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

type Status =
  | "Ready"
  | "Starting"
  | "Sending"
  | "Listening"
  | "Receiving"
  | "Decoding"
  | "Complete";

export default function App() {
  const [mode, setMode] = useState<Mode>("Send");
  const [status, setStatus] = useState<Status>("Ready");
  const [image, setImage] = useState<Frame>();
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const [working, setWorking] = useState(true);
  const [meter, setMeter] = useState<number[]>([]);
  const [popup, setPopup] = useState<
    "guide" | "history" | "preview" | "account" | null
  >(null);
  const [dragging, setDragging] = useState(false);
  const [missed, setMissed] = useState(0);
  const picture = useRef<HTMLInputElement>(null);
  const wav = useRef<HTMLInputElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const current = useRef<Session | null>(null);
  const receiving = mode === "Receive";
  const complete = status === "Complete";
  const busy = !(complete || status === "Ready");
  const signedIn = useSignedIn();
  const accountLabel = signedIn ? "Account" : "Sign in";

  useEffect(() => {
    void choose();
    return () => current.current?.stop();
  }, []);
  useEffect(
    () => () => {
      if (image?.url.startsWith("blob:")) URL.revokeObjectURL(image.url);
    },
    [image],
  );

  function reset() {
    current.current?.stop();
    current.current = null;
    setError("");
    setMeter([]);
    setProgress(0);
    setStatus("Ready");
    setMissed(0);
    canvas.current?.getContext("2d")?.clearRect(0, 0, WIDTH, HEIGHT);
  }

  async function choose(file?: File) {
    reset();
    setWorking(true);
    try {
      setImage(await openImage(file));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setWorking(false);
    }
  }

  function start(file?: File) {
    if (busy || current.current) return;
    reset();
    setStatus(file ? "Decoding" : "Starting");
    const session = new Session({
      status: setStatus,
      progress: setProgress,
      meter: (data) => setMeter(levels(data)),
      line: ({ y, rgba, missingSyncs }) => {
        const ctx = canvas.current!.getContext("2d")!;
        ctx.putImageData(
          new ImageData(new Uint8ClampedArray(rgba), WIDTH),
          0,
          y,
        );
        setProgress((y + 1) / HEIGHT);
        setMissed(missingSyncs);
      },
      end: (failure) => {
        current.current = null;
        if (failure) {
          reset();
          setError(failure);
          return;
        }
        setProgress(1);
        setStatus("Complete");
        setMeter([]);
        record({
          mode,
          method: receiving ? (file ? "wav" : "microphone") : "speaker",
          createdAt: new Date().toISOString(),
        });
      },
    });
    current.current = session;
    if (receiving) void session.listen(file);
    else if (image) void session.play(image);
  }
  function saveAudio() {
    if (!image) return;
    const blob = new Blob([writeWav(encode(image.pixels), 48000)], {
      type: "audio/wav",
    });
    saveFile(URL.createObjectURL(blob), "wavedrop-rgb.wav");
  }
  const hint = receiving
    ? complete
      ? missed
        ? "Some row markers were weak. Check the image before saving."
        : "The full scan is ready. Save the reconstructed image as a PNG."
      : busy
        ? "Keep the devices close and this screen open while the signal plays."
        : "Start listening here, then play the photo. The first tones calibrate the receiver automatically."
    : complete
      ? "Playback finished. Check the photo on the receiving device."
      : busy
        ? "Keep your speaker near the receiving microphone until playback finishes."
        : "On the other device, select Receive and start listening before you send.";

  return (
    <>
      <header>
        <div className="bar">
          <div className="brand">
            <img src="/icon.svg" alt="" width={38} height={38} />
            WaveDrop
          </div>
          <nav>
            <button onClick={() => setPopup("history")} aria-label="History">
              <History size={18} />
              <span>History</span>
            </button>
            <div className="divider" />
            <button onClick={() => setPopup("guide")} aria-label="How it works">
              <CircleHelp size={18} />
              <span>How it works</span>
            </button>
            <button
              className="accountButton"
              onClick={() => setPopup("account")}
            >
              <UserRound size={17} />
              {accountLabel}
            </button>
          </nav>
        </div>
      </header>
      <main>
        <div className="intro">
          <div>
            <h1>{mode} a photo</h1>
            <p>
              {receiving
                ? "Rebuild a photo from your microphone or a WAV file."
                : "Turn a photo into sound and play it to a nearby device."}
            </p>
          </div>
          <div className="switch" role="group" aria-label="Transfer mode">
            {(["Send", "Receive"] as const).map((m) => (
              <button
                key={m}
                aria-pressed={mode === m}
                onClick={() => {
                  if (mode !== m) {
                    reset();
                    setMode(m);
                  }
                }}
                disabled={busy || working}
              >
                {m === "Send" ? (
                  <ArrowUpRight size={20} />
                ) : (
                  <ArrowDownLeft size={20} />
                )}
                {m}
              </button>
            ))}
          </div>
        </div>
        {error && (
          <div role="alert">
            <span>{error}</span>
            <button onClick={() => setError("")} aria-label="Dismiss error">
              <X size={18} />
            </button>
          </div>
        )}
        <section className="studio">
          <div className="card photo">
            <div
              className={"media" + (dragging ? " dragging" : "")}
              onDragOver={(e) => {
                e.preventDefault();
                if (!receiving && !busy && !working) setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                const f = e.dataTransfer.files[0];
                if (!receiving && !working && !busy && f) void choose(f);
              }}
            >
              {receiving ? (
                <>
                  <canvas
                    ref={canvas}
                    width={WIDTH}
                    height={HEIGHT}
                    aria-label="Decoded photo"
                  />
                  {progress === 0 && (
                    <div className="placeholder">
                      <Radio size={42} />
                      <b>{busy ? "Waiting for signal" : "No signal yet"}</b>
                      <p>Your photo will appear here.</p>
                    </div>
                  )}
                </>
              ) : (
                image && <img src={image.url} alt={image.name} />
              )}
              {busy && progress > 0 && (
                <div className="scan" style={{ top: progress * 100 + "%" }} />
              )}
              {(receiving ? complete : !!image) && (
                <button
                  title="Expand photo"
                  className="expand"
                  onClick={() => setPopup("preview")}
                >
                  <Maximize2 size={17} />
                </button>
              )}
              {dragging && <div className="drop">Drop a photo here</div>}
            </div>
            <div className="caption">
              <span className="imageIcon">
                <Picture size={21} />
              </span>
              <div className="min-w-0 flex-1">
                <strong>
                  {receiving
                    ? complete
                      ? "Received photo"
                      : busy
                        ? "Incoming photo"
                        : "Photo preview"
                    : (image?.name ?? "Select a photo")}
                </strong>
                <p>
                  {receiving && busy
                    ? Math.round(progress * HEIGHT) + " of 72 rows"
                    : image?.url === "/alpine.svg" && !receiving
                      ? "Sample image"
                      : "96 × 72 px"}
                </p>
              </div>
              {receiving ? (
                <button
                  className="secondary"
                  disabled={!complete}
                  onClick={() =>
                    saveFile(canvas.current!.toDataURL(), "wavedrop.png")
                  }
                >
                  <Download size={17} />
                  Save PNG
                </button>
              ) : (
                <button
                  className="secondary"
                  disabled={busy || working}
                  onClick={() => picture.current?.click()}
                >
                  <ImagePlus size={17} />
                  {image ? "Change photo" : "Choose photo"}
                </button>
              )}
            </div>
            <input
              ref={picture}
              type="file"
              aria-label="Choose photo"
              hidden
              accept="image/jpeg,image/png,image/webp,image/avif"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void choose(f);
                e.target.value = "";
              }}
            />
          </div>
          <div className="card console">
            <div className="flex items-center justify-between">
              <h2>
                <AudioLines className="blue" size={23} />
                Audio signal
              </h2>
              <span
                role="status"
                className={"status" + (busy ? " active" : "")}
              >
                {complete ? <Check size={14} /> : <i />}
                {status}
              </span>
            </div>
            <div className="monitor">
              <Signal
                progress={progress}
                frame={receiving ? undefined : image}
                meter={meter}
                receiving={receiving}
              />
              <div className="clock">
                <span>{clock(progress)}</span>
                <span>{busy ? Math.round(progress * 100) + "%" : ""}</span>
                <span>{clock(1)}</span>
              </div>
            </div>
            <dl>
              <div>
                <dt>Color mode</dt>
                <dd>
                  <span className="dots">
                    <i />
                    <i />
                    <i />
                  </span>
                  RGB
                </dd>
              </div>
              <div>
                <dt>Resolution</dt>
                <dd>
                  96 × 72 <small>px</small>
                </dd>
              </div>
              <div>
                <dt>Frequency</dt>
                <dd>
                  1.5 – 2.3 <small>kHz</small>
                </dd>
              </div>
            </dl>
            <div className="actions">
              <button
                className={busy ? "stop primary" : "primary"}
                disabled={!busy && !receiving && (working || !image)}
                onClick={() => (busy ? reset() : start())}
              >
                {busy ? (
                  <>
                    <Square size={17} fill="currentColor" />
                    Stop {receiving ? "listening" : "sending"}
                  </>
                ) : receiving ? (
                  <>
                    <Mic size={20} />
                    {complete ? "Listen again" : "Start listening"}
                  </>
                ) : (
                  <>
                    <Volume2 size={21} />
                    {complete ? "Send again" : "Start sending"}
                  </>
                )}
              </button>
              <button
                className="secondary"
                disabled={busy || (!receiving && (working || !image))}
                onClick={() => (receiving ? wav.current?.click() : saveAudio())}
              >
                {receiving ? (
                  <>
                    <FileAudio size={18} />
                    Import WAV
                  </>
                ) : (
                  <>
                    <Download size={18} />
                    Download WAV
                  </>
                )}
              </button>
              <input
                ref={wav}
                type="file"
                hidden
                aria-label="Import WAV"
                accept=".wav,audio/wav"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) start(f);
                  e.target.value = "";
                }}
              />
            </div>
          </div>
        </section>
        <div className="hint">
          <Info size={19} />
          <p>{hint}</p>
        </div>
      </main>
      {popup && (
        <Dialog
          close={() => setPopup(null)}
          title={
            popup === "guide"
              ? "How it works"
              : popup === "history"
                ? "Transfer history"
                : popup === "account"
                  ? accountLabel
                  : "Photo preview"
          }
        >
          {popup === "guide" ? (
            <Guide />
          ) : popup === "history" ? (
            <TransferHistory openAccount={() => setPopup("account")} />
          ) : popup === "account" ? (
            <Account close={() => setPopup(null)} />
          ) : (
            <img
              className="preview"
              src={receiving ? canvas.current?.toDataURL() : image?.url}
              alt="Expanded photo"
            />
          )}
        </Dialog>
      )}
    </>
  );
}
