import { afterEach, beforeEach, describe, expect, test } from "bun:test";

process.env.NEXT_PUBLIC_UMAMI_WEBSITE_ID = "test-site";
const { captureError, flushEvents, track, trackOnce, visitorId } = await import("../src/lib/analytics");

const calls: unknown[][] = [];
const globals = globalThis as unknown as { window?: unknown; localStorage?: unknown };
const original = { window: globals.window, localStorage: globals.localStorage };

beforeEach(() => {
  calls.length = 0;
  const store = new Map<string, string>();
  globals.window = {};
  globals.localStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
  };
});
afterEach(() => Object.assign(globals, original));

const load = () => {
  (globals.window as Record<string, unknown>).umami = {
    track: (...args: unknown[]) => calls.push(args),
    captureException: (error: unknown) => calls.push(["error", error]),
  };
};

describe("analytics", () => {
  test("events fired before the tracker loads are sent once it does", () => {
    track("early", { a: 1 });
    load();
    flushEvents();
    flushEvents();
    track("late");
    expect(calls).toEqual([["early", { a: 1 }], ["late", undefined]]);
  });

  test("trackOnce sends one event per key", () => {
    load();
    trackOnce("a", "play");
    trackOnce("a", "play");
    trackOnce("b", "play");
    expect(calls).toHaveLength(2);
  });

  test("the visitor id is stable, and empty when storage is blocked", () => {
    expect(visitorId()).toBe(visitorId());
    expect(visitorId().length).toBeLessThanOrEqual(50);
    globals.localStorage = { getItem: () => { throw new Error("blocked"); } };
    expect(visitorId()).toBe("");
  });

  test("a blocked tracker never throws", () => {
    expect(() => captureError(new Error("x"))).not.toThrow();
  });
});
