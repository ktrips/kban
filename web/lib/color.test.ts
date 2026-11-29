import test from "node:test";
import assert from "node:assert/strict";
import { autoHue, hueOf, shortFull, HUES } from "./color.ts";

test("autoHue: first is the first palette color, then the one farthest from used", () => {
  assert.equal(autoHue([]), HUES[0]);
  const h = autoHue([0]);
  assert.ok(Math.abs(h - 180) <= 20);
  assert.ok(!([0, 20].includes(autoHue([0, 20]))));
});
test("hueOf: saved hue wins (including 0), else stable per repo", () => {
  assert.equal(hueOf({ full: "a/b", hue: 0 }), 0);
  assert.equal(hueOf({ full: "a/b" }), hueOf({ full: "a/b" }));
});
test("shortFull: drops the owner only for the board account", () => {
  assert.equal(shortFull("ktrips/kban", "ktrips"), "kban");
  assert.equal(shortFull("KTrips/kban", "ktrips"), "kban");
  assert.equal(shortFull("other/x", "ktrips"), "other/x");
  assert.equal(shortFull("ktrips/kban"), "ktrips/kban");
});
