import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { collectFindings, parseCheck } from "./check.ts";
import { parseMarkers } from "./body.ts";

const path = "../templates/.github/kban/resolve.js";
const k = existsSync(path) ? createRequire(import.meta.url)(`../${path}`) : null;
const opts = { skip: !k && "templates がない環境" };
const H = 3600 * 1000, now = Date.parse("2026-12-01T00:00:00Z");

test("judge: PR merged but the card is behind", opts, () => {
  const pr = { state: "closed", merged: true, mergedAt: now - H };
  assert.equal(k.judge({ stage: "building", pr, now }).kind, "behind");
  assert.equal(k.judge({ stage: "testing", pr, now }).kind, "behind");
  assert.equal(k.judge({ stage: "deploying", pr, now }), null); // マージ直後のデプロイは待つ
  assert.equal(k.judge({ stage: "verifying", pr, now }), null);
});
test("judge: deploy takes too long after merge", opts, () => {
  const pr = { state: "closed", merged: true, mergedAt: now - 25 * H };
  assert.equal(k.judge({ stage: "deploying", pr, now }).kind, "deploy");
});
test("judge: building with no PR for over 24h (Actions vs local)", opts, () => {
  assert.equal(k.judge({ stage: "building", pr: null, since: now - 23 * H, now }), null);
  const a = k.judge({ stage: "building", pr: null, since: now - 25 * H, now });
  assert.equal(a.kind, "stalled"); assert.match(a.message, /Actions/);
  assert.match(k.judge({ stage: "building", runner: "local", pr: null, since: now - 25 * H, now }).message, /手元の Claude/);
  assert.equal(k.judge({ stage: "building", pr: { state: "open", merged: false, mergedAt: 0 }, since: now - 99 * H, now }), null);
});
test("judge: closed unmerged PR and long verifying", opts, () => {
  assert.equal(k.judge({ stage: "testing", pr: { state: "closed", merged: false, mergedAt: 0 }, now }).kind, "pr-closed");
  assert.equal(k.judge({ stage: "verifying", pr: null, since: now - 73 * H, now }).kind, "waiting");
  assert.equal(k.judge({ stage: "verifying", pr: null, since: now - 71 * H, now }), null);
  assert.equal(k.judge({ stage: "backlog", pr: null, now }), null);
});
test("the check marker round-trips through kban's parser", opts, () => {
  const body = `x\n${k.checkMarker(1700000000, { kind: "stalled", message: "止まっています --> 本当" })}\n<!-- kban:remind=1700000100 -->`;
  const m = parseMarkers(body);
  assert.equal(m.remind, 1700000100);
  const f = parseCheck(m.check);
  assert.equal(f?.kind, "stalled"); assert.equal(f?.since, 1700000000); assert.ok(!f?.message.includes("-->"));
});
test("collectFindings: oldest first, done excluded", () => {
  const out = collectFindings([
    { stage: "building", check: "200;stalled;b" }, { stage: "done", check: "50;behind;x" }, { stage: "testing", check: "100;behind;a" }, { stage: "ready" },
  ] as { stage: "building"; check?: string }[]);
  assert.deepEqual(out.map((c) => c.finding.message), ["a", "b"]);
});
