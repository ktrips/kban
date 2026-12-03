import { test } from "node:test";
import assert from "node:assert/strict";
import { buildAlerts, type AlertRepo } from "./alerts.ts";

const now = Date.parse("2026-12-03T00:00:00Z");
const ago = (h: number) => new Date(now - h * 36e5).toISOString();
const repo = (cards: AlertRepo["cards"], full = "ktrips/kfit"): AlertRepo => ({ boardId: "b1", boardName: "ktrips", full, name: full.split("/")[1], cards });
const run = (repos: AlertRepo[], extra: Partial<Parameters<typeof buildAlerts>[0]> = {}) =>
  buildAlerts({ githubBroken: false, brokenOwners: [], repos, dismissed: [], now, ...extra });

test("GitHub の連携切れは先頭に出て、既読にできない", () => {
  const r = run([repo([{ number: 1, title: "A", stage: "verifying", updatedAt: ago(1) }])], { githubBroken: true, dismissed: ["github:self"] });
  assert.equal(r.alerts[0].id, "github:self");
  assert.equal(r.alerts[0].sticky, true);
  assert.equal(r.alerts[0].href, "/api/github/connect");
  assert.equal(r.alerts.length, 2);
});

test("確認待ちは要対応、実行中は24時間以内だけ、完了は3日以内だけ", () => {
  const r = run([repo([
    { number: 1, title: "確認", stage: "verifying", updatedAt: ago(100) },
    { number: 2, title: "実装中", stage: "testing", updatedAt: ago(2) },
    { number: 3, title: "古い実装中", stage: "building", updatedAt: ago(30) },
    { number: 4, title: "完了", stage: "done", updatedAt: ago(24) },
    { number: 5, title: "古い完了", stage: "done", updatedAt: ago(24 * 4) },
    { number: 6, title: "未着手", stage: "backlog", updatedAt: ago(1) },
  ])]);
  assert.deepEqual(r.alerts.map((a) => [a.kind, a.level, a.title]), [
    ["review", "action", "確認"], ["progress", "info", "実装中"], ["done", "info", "完了"],
  ]);
  assert.equal(r.alerts[0].href, "#b/b1/ktrips/kfit?focus=review");
});

test("定期チェックのずれは要対応(確認待ち・完了したものは別扱い)", () => {
  const check = "1780000000;stale-pr;PR が 3 日止まっています";
  const r = run([repo([
    { number: 1, title: "ずれ", stage: "building", updatedAt: ago(50), check },
    { number: 2, title: "確認中でずれ", stage: "verifying", updatedAt: ago(5), check },
    { number: 3, title: "完了でずれ", stage: "done", updatedAt: ago(100), check },
  ])]);
  assert.deepEqual(r.alerts.map((a) => a.kind).sort(), ["check", "review"]);
  assert.match(r.alerts.find((a) => a.kind === "check")!.detail, /3 日止まっています/);
});

test("既読にしたものは出ない。カードが動けば id が変わってまた出る", () => {
  const card = { number: 2, title: "実装中", stage: "testing", updatedAt: ago(2) };
  assert.equal(run([repo([card])], { dismissed: ["progress:ktrips/kfit#2:testing"] }).alerts.length, 0);
  assert.equal(run([repo([{ ...card, stage: "deploying" }])], { dismissed: ["progress:ktrips/kfit#2:testing"] }).alerts.length, 1);
});

test("もう出ない既読は整理の対象。読めなかったリポジトリのものは残す", () => {
  const r = run([repo([{ number: 2, title: "x", stage: "backlog", updatedAt: ago(1) }])], {
    dismissed: ["progress:ktrips/kfit#2:testing", "done:ktrips/kmap#9", "github:owner:a@b.c"],
  });
  assert.deepEqual(r.stale.sort(), ["github:owner:a@b.c", "progress:ktrips/kfit#2:testing"]);
});

test("共有ボードの持ち主の連携切れは知らせだけ(既読にできる)", () => {
  const r = run([], { brokenOwners: [{ email: "a@b.c", boardName: "共有" }] });
  assert.equal(r.alerts[0].kind, "owner-github");
  assert.equal(r.alerts[0].level, "info");
  assert.equal(r.alerts[0].sticky, undefined);
  assert.equal(run([], { brokenOwners: [{ email: "a@b.c", boardName: "共有" }], dismissed: ["github:owner:a@b.c"] }).alerts.length, 0);
});

test("同じリポジトリが複数のボードにあっても 1 回だけ", () => {
  const c = { number: 1, title: "A", stage: "verifying", updatedAt: ago(1) };
  assert.equal(run([repo([c]), { ...repo([c]), boardId: "b2" }]).alerts.length, 1);
});
