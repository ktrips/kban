import { bad, me } from "@/lib/access";
import { handle } from "@/lib/route";
import { boardsFor, saveUser, type User } from "@/lib/store";
import { githubState } from "@/lib/ghstatus";
import { cachedCards } from "@/lib/cardcache";
import { buildAlerts, type AlertRepo } from "@/lib/alerts";

export const dynamic = "force-dynamic";
const KEEP = 300; // 既読の id を覚えておく上限

/** いまのお知らせ(既読を除く)。もう出ない既読はここで整理する。 */
async function current(u: User) {
  const { own, shared } = await boardsFor(u.uid, u.email);
  const mine = await githubState(u.uid);
  const owners = new Map<string, ReturnType<typeof githubState>>();
  const repos: AlertRepo[] = [];
  const brokenOwners = new Map<string, string>();
  await Promise.all([...own, ...shared].map(async (b) => {
    let s = mine;
    if (b.owner !== u.uid) {
      if (!owners.has(b.owner)) owners.set(b.owner, githubState(b.owner));
      s = await owners.get(b.owner)!;
      if (s.state !== "ok") brokenOwners.set(b.ownerEmail, b.name);
    }
    if (s.state !== "ok" || !s.token) return;
    const token = s.token;
    await Promise.all(b.repos.map(async (r) => {
      try { repos.push({ boardId: b.id, boardName: b.name, full: r.full, name: r.name, cards: await cachedCards(token, r) }); }
      catch { /* 読めないリポジトリは知らせない */ }
    }));
  }));
  const r = buildAlerts({
    githubBroken: mine.state === "broken",
    brokenOwners: [...brokenOwners].map(([email, boardName]) => ({ email, boardName })),
    repos, dismissed: u.dismissed || [],
  });
  if (r.stale.length) { u.dismissed = (u.dismissed || []).filter((id) => !r.stale.includes(id)); await saveUser(u); }
  return r.alerts;
}

export const GET = () =>
  handle(async () => {
    const alerts = await current(await me());
    return { alerts, count: alerts.length };
  });

/** 既読にする: { dismiss: [id…] } か { all: true }(連携切れのような既読にできないものは残る) */
export const POST = (req: Request) =>
  handle(async () => {
    const u = await me();
    const b = await req.json().catch(() => ({}));
    let ids: string[];
    if (b.all === true) ids = (await current(u)).filter((a) => !a.sticky).map((a) => a.id);
    else if (Array.isArray(b.dismiss) && b.dismiss.length <= 100 && b.dismiss.every((x: unknown) => typeof x === "string" && x.length <= 200)) ids = b.dismiss;
    else throw bad("既読にするお知らせを指定してください");
    ids = ids.filter((id) => id !== "github:self");
    u.dismissed = [...new Set([...(u.dismissed || []), ...ids])].slice(-KEEP);
    await saveUser(u);
  });
