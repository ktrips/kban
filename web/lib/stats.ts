import { weekOf } from "./sprint.ts";

/** スタート画面のリポジトリごとの数。カードの工程と更新時刻だけを渡す(週の区切りは見ている端末の時刻)。 */
export type StatCard = { stage: string; at: string; /** 定期チェックのずれ(lib/check.ts)がある */ check?: boolean };
export type RepoStats = { backlog: number; running: number; review: number; week: number };

export function repoStats(cards: StatCard[], now = new Date()): RepoStats {
  const monday = new Date(`${weekOf(now)}T00:00:00`).getTime();
  const n = (f: (c: StatCard) => boolean) => cards.filter(f).length;
  return {
    backlog: n((c) => c.stage === "backlog" || c.stage === "ready"), // バックログ + 次にやる
    running: n((c) => ["building", "testing", "deploying"].includes(c.stage)), // 実装・テスト・デプロイ中
    review: n((c) => c.stage === "verifying" || (!!c.check && c.stage !== "done")), // 確認待ち + 定期チェックが見つけたずれ(リポジトリ画面の「要確認」と同じ)
    week: n((c) => (c.stage === "verifying" || c.stage === "done") && Date.parse(c.at) >= monday), // 今週、実装が終わった
  };
}
