/** Umami, self-hosted. Everything here does nothing when the website id is not set. */
export const UMAMI_ID = process.env.NEXT_PUBLIC_UMAMI_WEBSITE_ID;
export const UMAMI_URL = "https://umami.natee.my.id";
export const UMAMI_DOMAIN = "otakudesu.natee.my.id";

type EventData = Record<string, string | number | boolean | null | undefined>;

declare global {
  interface Window {
    umami?: {
      track: (name: string, data?: EventData) => void;
      identify: (data: EventData) => void;
      captureException?: (error: unknown) => void;
    };
  }
}

const VISITOR_KEY = "natee.visitor.v1";
const MAX_QUEUE = 20;
const queue: [string, EventData | undefined][] = [];
const sent = new Set<string>();

/** Random id for this browser: there are no accounts. Empty when storage is off. */
export function visitorId(): string {
  try {
    const saved = localStorage.getItem(VISITOR_KEY);
    if (saved) return saved;
    // `randomUUID` only exists on HTTPS and localhost.
    const id = crypto.randomUUID();
    localStorage.setItem(VISITOR_KEY, id);
    return id;
  } catch {
    return "";
  }
}

/** Events fired before the tracker has loaded wait for `flushEvents`. */
export function track(name: string, data?: EventData): void {
  if (!UMAMI_ID || typeof window === "undefined") return;
  if (window.umami) window.umami.track(name, data);
  else if (queue.length < MAX_QUEUE) queue.push([name, data]);
}

/** One event per `key` per page load, for signals that repeat (play, scroll). */
export function trackOnce(key: string, name: string, data?: EventData): void {
  if (sent.has(`${name}:${key}`)) return;
  sent.add(`${name}:${key}`);
  track(name, data);
}

export function flushEvents(): void {
  for (const [name, data] of queue.splice(0)) window.umami?.track(name, data);
}

/** Errors React catches never reach `window.onerror`, so report them by hand. */
export function captureError(error: unknown): void {
  if (UMAMI_ID && typeof window !== "undefined") window.umami?.captureException?.(error);
}
