import { STAGES } from "./stages.ts";
import { parseCheck } from "./check.ts";

/**
 * お知らせ(スタート画面の通知カードと、アプリのバッジの数)。
 * GitHub の連携切れと、カードの更新・進捗から作る。保存はせず、いまの状態から毎回作る。
 * 「既読」にした id だけユーザーに覚えさせる(User.dismissed)。カードが別の工程へ移れば id が変わるので、また出る。
 */
export type AlertCard = { number: number; title: string; stage: string; updatedAt: string; check?: string };
export type AlertRepo = { boardId: string; boardName: string; full: string; name: string; cards: AlertCard[] };
export type AlertKind = "github" | "owner-github" | "review" | "check" | "progress" | "done";
export type Alert = {
  id: string;
  kind: AlertKind;
  /** action: あなたが何かする(再連携・確認)。info: 知らせだけ */
  level: "action" | "info";
  title: string;
  detail: string;
  /** 押すと開く先(画面内は #b/…、連携は /api/github/connect) */
  href?: string;
  label?: string;
  /** 発生・更新の時刻(ISO) */
  at?: string;
  /** 既読にできない(直すまで残る) */
  sticky?: boolean;
};
export type AlertInput = {
  /** 自分の GitHub 連携が切れている */
  githubBroken: boolean;
  /** 共有されたボードで、持ち主の GitHub 連携が切れているもの */
  brokenOwners: { email: string; boardName: string }[];
  /** 読めたリポジトリ(読めなかったものは入れない) */
  repos: AlertRepo[];
  dismissed: string[];
  now?: number;
};

const HOUR = 36e5;
export const PROGRESS_HOURS = 24;
export const DONE_DAYS = 3;
const RUNNING = ["building", "testing", "deploying"];
const stageName = (s: string) => STAGES.find((x) => x.id === s)?.name || s;
const repoOf = (id: string) => /^(?:review|check|progress|done):([^#]+)#/.exec(id)?.[1];

export function buildAlerts(i: AlertInput): { alerts: Alert[]; /** もう出ない既読(整理してよい id) */ stale: string[] } {
  const now = i.now ?? Date.now();
  const all: Alert[] = [];
  if (i.githubBroken) {
    all.push({
      id: "github:self", kind: "github", level: "action", sticky: true,
      title: "GitHub の連携が切れています",
      detail: "ボードの読み込みやカードの更新ができません。再連携すると元に戻ります。",
      href: "/api/github/connect", label: "GitHub を再連携",
    });
  }
  for (const o of i.brokenOwners) {
    all.push({
      id: `github:owner:${o.email}`, kind: "owner-github", level: "info",
      title: `ボード「${o.boardName}」の GitHub 連携が切れています`,
      detail: `持ち主(${o.email})が GitHub を再連携するまで、このボードのカードは読み込めません。`,
    });
  }
  const seen = new Set<string>();
  for (const r of i.repos) {
    if (seen.has(r.full)) continue; // 同じリポジトリが複数のボードにあっても 1 回だけ
    seen.add(r.full);
    const open = `#b/${r.boardId}/${r.full}`;
    for (const c of r.cards) {
      const age = now - Date.parse(c.updatedAt);
      const where = `${r.name} #${c.number}`;
      if (c.stage === "verifying") {
        all.push({ id: `review:${r.full}#${c.number}`, kind: "review", level: "action", title: c.title, at: c.updatedAt,
          detail: `${where} · 確認待ちです。動作を見て、OK なら完了、直すなら差し戻し`, href: `${open}?focus=review`, label: "確認する" });
        continue;
      }
      const f = c.stage !== "done" ? parseCheck(c.check) : null;
      if (f) {
        all.push({ id: `check:${r.full}#${c.number}:${f.since}`, kind: "check", level: "action", title: c.title, at: c.updatedAt,
          detail: `${where} · ⚠ ${f.message}`, href: `${open}?focus=review`, label: "開く" });
      } else if (RUNNING.includes(c.stage) && age <= PROGRESS_HOURS * HOUR) {
        all.push({ id: `progress:${r.full}#${c.number}:${c.stage}`, kind: "progress", level: "info", title: c.title, at: c.updatedAt,
          detail: `${where} · 「${stageName(c.stage)}」に進みました`, href: `${open}?focus=running`, label: "見る" });
      } else if (c.stage === "done" && age <= DONE_DAYS * 24 * HOUR) {
        all.push({ id: `done:${r.full}#${c.number}`, kind: "done", level: "info", title: c.title, at: c.updatedAt,
          detail: `${where} · 完了しました`, href: open, label: "見る" });
      }
    }
  }
  const ids = new Set(all.map((a) => a.id));
  const stale = i.dismissed.filter((id) => !ids.has(id) && (id.startsWith("github:owner:") || (repoOf(id) !== undefined && seen.has(repoOf(id)!))));
  const hidden = new Set(i.dismissed);
  const at = (a: Alert) => (a.at ? Date.parse(a.at) : Infinity); // 連携切れは常に先頭
  const alerts = all
    .filter((a) => a.sticky || !hidden.has(a.id))
    .sort((a, b) => (a.level === b.level ? 0 : a.level === "action" ? -1 : 1) || at(b) - at(a));
  return { alerts, stale };
}
