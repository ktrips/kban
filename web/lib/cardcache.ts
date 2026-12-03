import { listCards, type Card } from "./github";
import type { RepoSettings } from "./store";

/** リポジトリのカード一覧。GitHub への問い合わせは 60 秒だけ覚えておく(スタート画面の数とお知らせで共用) */
const cache = new Map<string, { at: number; cards: Card[] }>();
const TTL = 60_000;

export async function cachedCards(token: string, repo: RepoSettings): Promise<Card[]> {
  const hit = cache.get(repo.full);
  if (hit && Date.now() - hit.at < TTL) return hit.cards;
  const cards = await listCards(token, repo);
  cache.set(repo.full, { at: Date.now(), cards });
  return cards;
}
