import { useEffect, useRef, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, History, X } from "lucide-react";
import { api, clearLocal, localEntries, type Entry } from "./history";

export function Dialog({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="dialogBody">
        <div className="flex items-center justify-between gap-3 mb-5">
          <h2>{title}</h2>
          <button className="iconButton" onClick={close} aria-label="Close">
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

export function Guide() {
  return (
    <>
      <ol className="guide">
        <li>
          <b>Open WaveDrop on both devices.</b>
          <p>
            Keep them close, in a quiet room. Use speakers at moderate volume.
            The tones are audible to anyone nearby.
          </p>
        </li>
        <li>
          <b>Start the receiver first.</b>
          <p>
            Select Receive, tap Start listening and allow microphone access. Use
            HTTPS or localhost and keep the screen awake.
          </p>
        </li>
        <li>
          <b>Play the photo.</b>
          <p>
            Choose an image on the sender and tap Start sending. Each pixel
            plays as three tones for red, green and blue. After 54 seconds, save
            the reconstructed 96 × 72 picture on the receiver.
          </p>
        </li>
      </ol>
      <aside>
        <b>Trying it on one device?</b> Download the WAV, switch to Receive and
        import it. Both paths use the same RGB decoder.
      </aside>
    </>
  );
}

export function TransferHistory() {
  const [local, setLocal] = useState(localEntries);
  const [remote, setRemote] = useState<Entry[] | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [form, setForm] = useState<"login" | "register" | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [cloud, setCloud] = useState(false);
  const rows = cloud && remote ? remote : local;
  async function load() {
    const { entries } = await api("/transfers");
    setRemote(entries);
  }
  useEffect(() => {
    api("/status")
      .then(({ accounts }) => setEnabled(accounts))
      .catch(() => {});
    if (sessionStorage.getItem("wd-session"))
      load().catch((e) => setError(e.message));
  }, []);
  return (
    <div className="history">
      <p>
        Only transfer details are saved. Photos and audio stay on your device.
      </p>
      {remote && (
        <div className="flex gap-4 my-3">
          <button
            className="link"
            disabled={!cloud}
            onClick={() => setCloud(false)}
          >
            This device
          </button>
          <button
            className="link"
            disabled={cloud}
            onClick={() => setCloud(true)}
          >
            Account
          </button>
        </div>
      )}
      {!rows.length ? (
        <div className="empty">
          <History />
          <b>No transfers yet</b>
          <p>Completed transfers will appear here.</p>
        </div>
      ) : (
        <ul>
          {rows.map(({ mode, method, createdAt }, i) => (
            <li key={createdAt + i}>
              {mode === "Send" ? <ArrowUpRight /> : <ArrowDownLeft />}
              <span>
                {mode === "Send"
                  ? "Played signal"
                  : method === "wav"
                    ? "Imported WAV"
                    : "Received photo"}
              </span>
              <time>
                {new Date(createdAt).toLocaleString(undefined, {
                  dateStyle: "short",
                  timeStyle: "short",
                })}
              </time>
            </li>
          ))}
        </ul>
      )}
      <div className="flex justify-between items-center gap-3 flex-wrap">
        {enabled &&
          (!remote ? (
            <button className="link" onClick={() => setForm("login")}>
              Sign in to sync history
            </button>
          ) : (
            <button
              className="link"
              onClick={() => {
                sessionStorage.removeItem("wd-session");
                setRemote(null);
                setCloud(false);
              }}
            >
              Sign out
            </button>
          ))}
        {!cloud && rows.length > 0 && (
          <button
            className="link"
            onClick={() => {
              clearLocal();
              setLocal([]);
            }}
          >
            Clear local history
          </button>
        )}
      </div>
      {form && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            setLoading(true);
            setError("");
            try {
              const { token } = await api("/" + form, Object.fromEntries(data));
              sessionStorage.setItem("wd-session", token);
              await load();
              setForm(null);
              setCloud(true);
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setLoading(false);
            }
          }}
        >
          <p>
            New transfer details sync while signed in. Local history stays on
            this device.
          </p>
          <label>
            Email
            <input name="email" type="email" autoComplete="email" required />
          </label>
          <label>
            Password
            <input
              name="password"
              type="password"
              minLength={10}
              maxLength={128}
              placeholder="At least 10 characters"
              autoComplete={
                form === "login" ? "current-password" : "new-password"
              }
              required
            />
          </label>
          <button className="primary" disabled={loading}>
            {form === "login" ? "Sign in" : "Create account"}
          </button>
          <button
            type="button"
            className="link"
            onClick={() => setForm(form === "login" ? "register" : "login")}
          >
            {form === "login" ? "Create an account" : "Use an existing account"}
          </button>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
