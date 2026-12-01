import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseLaunchArgs, parseUpdaterState } from "../src/main/services/launchargs/parser.mts";

describe("parseLaunchArgs", () => {
  it("parses known flags case-insensitively and ignores unknown or non-flag args", () => {
    const parsed = parseLaunchArgs([
      "electron",
      ".",
      "--SETTINGS",
      "--unknown-flag=123",
      "ytmd://play/abc",
      "--Update-Dialog=Available",
      "--play-pause",
    ]);

    assert.deepEqual([...parsed.keys()], ["settings", "update-dialog", "play-pause"]);
    assert.equal(parsed.get("settings")?.value, undefined);
    assert.equal(parsed.get("update-dialog")?.value, "Available");
  });

  it("keeps the last value when a flag is repeated and preserves '=' inside values", () => {
    const parsed = parseLaunchArgs([
      "--update-dialog=checking",
      "--update-dialog=a=b",
    ]);

    assert.equal(parsed.get("update-dialog")?.value, "a=b");
  });
});

describe("parseUpdaterState", () => {
  it("returns undefined for missing or empty values", () => {
    assert.equal(parseUpdaterState(undefined), undefined);
    assert.equal(parseUpdaterState(""), undefined);
  });

  it("normalizes valid states and falls back to checking for invalid values", () => {
    assert.equal(parseUpdaterState("DOWNLOADED"), "downloaded");
    assert.equal(parseUpdaterState("not-available"), "not-available");

    let invalidSeen = "";
    assert.equal(parseUpdaterState("bogus", (v) => { invalidSeen = v; }), "checking");
    assert.equal(invalidSeen, "bogus");
  });
});
