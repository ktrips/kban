import { me, bad } from "@/lib/access";
import { handle } from "@/lib/route";
import { fillRepoWebUrls, listCards, repoPushedAt } from "@/lib/github";
import { boardsFor, createBoard, githubToken, saveBoard } from "@/lib/store";

export const dynamic = "force-dynamic";
const statCache = new Map<string, { at: number; cards: { stage: string; at: string; check?: boolean }[] }>();

export const GET = () =>
  handle(async () => {
    const u = await me();
    const { own, shared } = await boardsFor(u.uid, u.email);
    const mine = u.github ? await githubToken(u.uid) : null;
    await Promise.all([
      ...own.map(async (b) => { if (mine && await fillRepoWebUrls(mine, b.repos)) await saveBoard(b); }),
      ...shared.filter((b) => b.members[u.email] === "editor").map(async (b) => {
        const t = await githubToken(b.owner);
        if (t && await fillRepoWebUrls(t, b.repos)) await saveBoard(b);
      }),
    ]);
    // 最終更新(push)の新しい順に並べるための時刻。GitHub の操作はボード持ち主のトークンで行う。
    const pushed: Record<string, string> = {};
    await Promise.all([...own, ...shared].map(async (b) => {
      const t = b.owner === u.uid ? mine : await githubToken(b.owner);
      if (t) Object.assign(pushed, await repoPushedAt(t, b.repos.map((r) => r.full)));
    }));
    // リポジトリごとのカードの工程(数を出すため)。GitHub への問い合わせは 60 秒だけ覚えておく
    const stat: Record<string, { stage: string; at: string; check?: boolean }[]> = {};
    await Promise.all([...own, ...shared].flatMap((b) => b.repos.map(async (r) => {
      const t = b.owner === u.uid ? mine : await githubToken(b.owner);
      if (!t) return;
      const hit = statCache.get(r.full);
      if (hit && Date.now() - hit.at < 60_000) { stat[r.full] = hit.cards; return; }
      try {
        const cards = (await listCards(t, r)).map((c) => ({ stage: c.stage, at: c.updatedAt, check: c.check ? true : undefined }));
        statCache.set(r.full, { at: Date.now(), cards });
        stat[r.full] = cards;
      } catch { /* 読めないリポジトリは数を出さない */ }
    })));
    const view = (b: (typeof own)[number]) => ({ id: b.id, name: b.name, ownerEmail: b.ownerEmail, account: b.account, repos: b.repos.map((r) => ({ full: r.full, name: r.name, about: r.about, target: r.target, url: r.url, appUrl: r.appUrl, hue: r.hue, pushedAt: pushed[r.full], cards: stat[r.full] })), members: Object.keys(b.members).length });
    return { own: own.map(view), shared: shared.map((b) => ({ ...view(b), role: b.members[u.email] })) };
  });

export const POST = (req: Request) =>
  handle(async () => {
    const u = await me();
    if (!u.github) throw bad("ボードを作るには GitHub の連携が必要です");
    const { name } = await req.json();
    // 名前を空にすると GitHub のアカウント名(ktrips など)がボード名になる
    const b = await createBoard(u, String(name || "").trim().slice(0, 60) || undefined);
    return { id: b.id };
  });
