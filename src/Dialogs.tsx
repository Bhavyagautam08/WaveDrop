import { useEffect, useRef, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, History, X } from "lucide-react";
import {
  api,
  clearLocal,
  localEntries,
  setSession,
  useSignedIn,
  type Entry,
} from "./history";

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
            Choose an image on the sender and tap Start sending. The signal
            starts with automatic calibration, followed by red, green and blue
            tones. After about 1 minute 56 seconds, save the reconstructed 96 ×
            72 picture on the receiver.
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

export function Account({ close }: { close: () => void }) {
  const signedIn = useSignedIn();
  const [service, setService] = useState<
    "checking" | "ready" | "disabled" | "offline"
  >("checking");
  const [register, setRegister] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  useEffect(() => {
    if (signedIn || service !== "checking") return;
    api("/status")
      .then(({ accounts }) => setService(accounts ? "ready" : "disabled"))
      .catch(() => setService("offline"));
  }, [signedIn, service]);

  if (signedIn)
    return (
      <div className="account">
        <p>
          You're signed in on this tab. Open History to see your synced
          transfers. Photos and audio stay on your device.
        </p>
        <button
          className="secondary"
          onClick={() => {
            setSession(null);
            close();
          }}
        >
          Sign out
        </button>
      </div>
    );
  if (service === "checking") return <p>Checking account availability…</p>;
  if (service !== "ready")
    return (
      <div className="account">
        <p>
          {service === "disabled"
            ? "Accounts are disabled on this server. To enable sign-in, set MONGODB_URI and JWT_SECRET in the server’s .env file and restart it."
            : "The account service is unreachable. Check your connection and try again."}
        </p>
        <p>You can still send and receive photos without an account.</p>
        <button className="secondary" onClick={() => setService("checking")}>
          Check again
        </button>
      </div>
    );
  return (
    <form
      className="account"
      onSubmit={async (event) => {
        event.preventDefault();
        if (loading) return;
        const data = Object.fromEntries(new FormData(event.currentTarget));
        setLoading(true);
        setError("");
        try {
          const { token } = await api(register ? "/register" : "/login", data);
          if (!active.current) return;
          if (!token)
            throw new Error("The server did not return a session. Try again.");
          setSession(token);
          close();
        } catch (e) {
          setError((e as Error).message);
        } finally {
          setLoading(false);
        }
      }}
    >
      <p>
        {register
          ? "Create an account to sync new transfer details."
          : "Sign in to sync new transfer details."}{" "}
        Photos and audio stay on your device.
      </p>
      <label>
        Email
        <input
          name="email"
          type="email"
          autoComplete="email"
          maxLength={254}
          required
        />
      </label>
      <label>
        Password
        <input
          name="password"
          type="password"
          minLength={10}
          maxLength={128}
          placeholder="At least 10 characters"
          autoComplete={register ? "new-password" : "current-password"}
          required
        />
      </label>
      {error && <div role="alert">{error}</div>}
      <button className="primary" disabled={loading}>
        {loading ? "Please wait…" : register ? "Create account" : "Sign in"}
      </button>
      <button
        type="button"
        className="link"
        disabled={loading}
        onClick={() => {
          setRegister(!register);
          setError("");
        }}
      >
        {register ? "Use an existing account" : "Create an account"}
      </button>
    </form>
  );
}

export function TransferHistory({ openAccount }: { openAccount: () => void }) {
  const signedIn = useSignedIn();
  const [local, setLocal] = useState(localEntries);
  const [remote, setRemote] = useState<Entry[] | null>(null);
  const [error, setError] = useState("");
  const [cloud, setCloud] = useState(false);
  const rows = cloud && signedIn && remote ? remote : local;
  useEffect(() => {
    if (!signedIn) return;
    api("/transfers")
      .then(({ entries }) => setRemote(entries))
      .catch((e) => setError(e.message));
  }, [signedIn]);
  return (
    <div className="history">
      <p>
        Only transfer details are saved. Photos and audio stay on your device.
      </p>
      {signedIn && remote && (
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
        <button className="link" onClick={openAccount}>
          {signedIn ? "Manage account" : "Sign in to sync history"}
        </button>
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
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
