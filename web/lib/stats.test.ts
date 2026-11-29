import { test } from "node:test";
import assert from "node:assert/strict";
import { repoStats } from "./stats.ts";

test("repoStats counts by stage, and this week's finished cards", () => {
  const now = new Date(2026, 11, 2, 12); // 水曜。その週の月曜は 12/1
  const at = (d: number) => new Date(2026, 11, d, 9).toISOString();
  const s = repoStats([
    { stage: "backlog", at: at(1) }, { stage: "ready", at: at(1) }, { stage: "building", at: at(2) }, { stage: "testing", at: at(2) },
    { stage: "verifying", at: at(1) }, { stage: "verifying", at: at(-3) }, { stage: "done", at: at(2) }, { stage: "done", at: at(-10) },
  ], now);
  assert.deepEqual(s, { backlog: 2, running: 2, review: 2, week: 2 });
  // 定期チェックのずれも要確認に数える(完了したものは除く)
  assert.equal(repoStats([{ stage: "building", at: at(2), check: true }, { stage: "done", at: at(2), check: true }, { stage: "ready", at: at(2) }], now).review, 1);
});
