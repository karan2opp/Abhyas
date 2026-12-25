import { toast } from "sonner";
import { apiBaseUrl } from "@/lib/apiUrl";

// The live server sleeps when nobody uses it and restarts on every deploy. Until it is ready the host answers in its place,
// without the headers a browser needs, so requests fail as if the server didn't exist ("CORS error").

const MAX_WAIT_MS = 2 * 60 * 1000;
const PROBE_EVERY_MS = 3000;
const TOAST_ID = "server-starting";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** True when a request got no answer from our server: nothing came back, or the host said it isn't up. */
export const isServerUnavailable = (error: any): boolean => {
  if (error.code === "ERR_CANCELED" || error.code === "ECONNABORTED") return false;
  return !error.response || [502, 503, 504].includes(error.response.status);
};

const serverAnswers = async (timeoutMs: number) => {
  try {
    const res = await fetch(`${apiBaseUrl()}/health`, { cache: "no-store", signal: AbortSignal.timeout(timeoutMs) });
    return res.status < 500;
  } catch {
    return false;
  }
};

const probeUntilReady = async () => {
  const deadline = Date.now() + MAX_WAIT_MS;
  // A short network hiccup is over by now: carry on without showing anything.
  if (await serverAnswers(PROBE_EVERY_MS)) return true;

  // The landing page works without the server, so its visitors aren't told about it.
  if (window.location.pathname !== "/") {
    toast.loading("The server is starting. This can take about a minute, please wait.", { id: TOAST_ID, duration: Infinity });
  }
  try {
    while (Date.now() < deadline && navigator.onLine) {
      await sleep(PROBE_EVERY_MS);
      if (await serverAnswers(Math.max(1000, deadline - Date.now()))) return true;
    }
    return false;
  } finally {
    toast.dismiss(TOAST_ID);
  }
};

let waiting: Promise<boolean> | null = null;

/** Waits until the server answers; false when it doesn't in time or the person is offline. Everyone waiting shares one check. */
export const waitForServer = (): Promise<boolean> => {
  if (typeof window === "undefined" || !navigator.onLine) return Promise.resolve(false);
  waiting ??= probeUntilReady().finally(() => { waiting = null; });
  return waiting;
};
