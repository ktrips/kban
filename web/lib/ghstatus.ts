import { githubLogin } from "./github";
import { githubToken, getUser } from "./store";

/**
 * そのユーザーの GitHub 連携がいま使えるか。
 *   none: 連携していない / ok: 使える / broken: 連携済みなのに使えない(再連携が必要)
 * broken になるのは、保存したトークンが復号できない(AUTH_SECRET が変わった)・期限切れで更新できない・
 * GitHub が 401 を返す(認可の取り消し)とき。GitHub への確認は 5 分だけ覚えておく。
 */
export type GithubState = { state: "none" | "ok" | "broken"; token: string | null };
const cache = new Map<string, { at: number; token: string; ok: boolean }>();
const TTL = 5 * 60_000;

export async function githubState(uid: string): Promise<GithubState> {
  const u = await getUser(uid);
  if (!u?.github) return { state: "none", token: null };
  const token = await githubToken(uid);
  if (!token) return { state: "broken", token: null };
  const hit = cache.get(uid);
  if (hit && hit.token === token && Date.now() - hit.at < TTL) return hit.ok ? { state: "ok", token } : { state: "broken", token: null };
  try {
    await githubLogin(token);
    cache.set(uid, { at: Date.now(), token, ok: true });
    return { state: "ok", token };
  } catch (e) {
    if ((e as { status?: number }).status === 401) {
      cache.set(uid, { at: Date.now(), token, ok: false });
      return { state: "broken", token: null };
    }
    return { state: "ok", token }; // ネットワークや GitHub 側の一時的な失敗は、連携切れとは言わない
  }
}
