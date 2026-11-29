import type { Card } from "./github";

/**
 * 定期チェック(templates の kban-check.yml → resolve.js checkCards)が Issue に書くずれの印:
 * <!-- kban:check=時刻(秒);種類;メッセージ -->。kban は書かれたものを集めて「要確認」として出す。
 */
export type Finding = { since: number; kind: string; message: string };

export function parseCheck(s: string | undefined): Finding | null {
  const m = /^(\d+);([\w-]+);(.*)$/.exec(s || "");
  return m ? { since: Number(m[1]), kind: m[2], message: m[3] } : null;
}

/** ずれのあるカード(古く見つかったものが先)。完了したカードは出さない。 */
export function collectFindings<T extends Pick<Card, "check" | "stage">>(cards: T[]): (T & { finding: Finding })[] {
  return cards
    .map((c) => ({ c, finding: parseCheck(c.check) }))
    .filter((x): x is { c: T; finding: Finding } => !!x.finding && x.c.stage !== "done")
    .sort((a, b) => a.finding.since - b.finding.since)
    .map(({ c, finding }) => ({ ...c, finding }));
}
