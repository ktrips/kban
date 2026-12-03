import { test } from "node:test";
import assert from "node:assert/strict";
import { REFRESH_MARGIN_MS, expiresAtFrom, needsRefresh } from "./ghtoken.ts";

test("expires_in が無ければ期限なし(OAuth App のトークン)", () => {
  assert.equal(expiresAtFrom(undefined, 1000), undefined);
  assert.equal(expiresAtFrom(0, 1000), undefined);
});

test("expires_in は秒で、今からの時刻に足す", () => {
  assert.equal(expiresAtFrom(28800, 1000), 1000 + 28800 * 1000);
});

test("期限がないトークンは更新しない", () => {
  assert.equal(needsRefresh(undefined, 1e15), false);
});

test("期限の5分前から更新する", () => {
  const exp = 10_000_000;
  assert.equal(needsRefresh(exp, exp - REFRESH_MARGIN_MS - 1), false);
  assert.equal(needsRefresh(exp, exp - REFRESH_MARGIN_MS), true);
  assert.equal(needsRefresh(exp, exp + 1), true);
});
