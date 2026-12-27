import { describe, expect, test } from "bun:test";
import { parseGenres, toggleGenre } from "@/lib/genres";

describe("genre selection", () => {
  test("reads one, several or no genres from the URL", () => {
    expect(parseGenres()).toEqual([]);
    expect(parseGenres("action")).toEqual(["action"]);
    expect(parseGenres("action,comedy")).toEqual(["action", "comedy"]);
    expect(parseGenres(["action", "comedy"])).toEqual(["action", "comedy"]);
  });

  test("a click adds or removes, and order does not matter", () => {
    expect(toggleGenre(["comedy"], "action")).toEqual(["action", "comedy"]);
    expect(toggleGenre(["action", "comedy"], "action")).toEqual(["comedy"]);
  });
});
