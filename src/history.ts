import { useSyncExternalStore } from "react";

export type Mode = "Send" | "Receive";
export type Entry = {
  mode: Mode;
  method: "speaker" | "microphone" | "wav";
  createdAt: string;
};
const cacheKey = "wavedrop-log-v1";
const sessionKey = "wd-session";
function getToken() {
  try {
    return sessionStorage.getItem(sessionKey);
  } catch {
    return null;
  }
}
export function setSession(token: string | null) {
  if (token) sessionStorage.setItem(sessionKey, token);
  else sessionStorage.removeItem(sessionKey);
  window.dispatchEvent(new Event("wavedrop-session"));
}
function subscribe(listener: () => void) {
  window.addEventListener("wavedrop-session", listener);
  return () => window.removeEventListener("wavedrop-session", listener);
}
export function useSignedIn() {
  return useSyncExternalStore(subscribe, () => !!getToken());
}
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
  if (getToken()) {
    void api("/transfers", { mode: entry.mode, method: entry.method }).catch(
      () => {},
    );
  }
}
export function clearLocal() {
  localStorage.removeItem(cacheKey);
}
export async function api(path: string, body?: object) {
  const token = path === "/transfers" ? getToken() : null;
  const response = await fetch("/api" + path, {
    method: body ? "POST" : "GET",
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(6000),
  });
  if (response.status === 401 && token && token === getToken())
    setSession(null);
  const result = await response.json().catch(() => null);
  if (response.status === 429 && response.headers.get("Retry-After"))
    throw new Error(
      `Too many requests. Try again in ${response.headers.get("Retry-After")} seconds.`,
    );
  if (!response.ok || !result)
    throw new Error(
      result?.error ??
        "Account service is unavailable. Local transfers still work.",
    );
  return result;
}
