export type Mode = "Send" | "Receive";
export type Entry = {
  mode: Mode;
  method: "speaker" | "microphone" | "wav";
  createdAt: string;
};
const cacheKey = "wavedrop-log-v1";
export function localEntries(): Entry[] {
  try {
    return JSON.parse(localStorage.getItem(cacheKey) ?? "[]");
  } catch {
    return [];
  }
}
export function record(entry: Entry) {
  try {
    localStorage.setItem(
      cacheKey,
      JSON.stringify([entry, ...localEntries()].slice(0, 50)),
    );
  } catch {
    /* private browsing */
  }
  if (sessionStorage.getItem("wd-session")) {
    void api("/transfers", { mode: entry.mode, method: entry.method }).catch(
      () => {},
    );
  }
}
export function clearLocal() {
  localStorage.removeItem(cacheKey);
}
export async function api(path: string, body?: object) {
  const token = sessionStorage.getItem("wd-session");
  const response = await fetch("/api" + path, {
    method: body ? "POST" : "GET",
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(6000),
  });
  if (response.status === 401 && path === "/transfers")
    sessionStorage.removeItem("wd-session");
  const result = await response.json().catch(() => null);
  if (!response.ok || !result)
    throw new Error(
      result?.error ??
        "Account service is unavailable. Local transfers still work.",
    );
  return result;
}
