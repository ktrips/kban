import { access, bad } from "@/lib/access";
import { handle, Ctx } from "@/lib/route";
import { saveBoard } from "@/lib/store";
import { ensureLabels, gh, homepageUrl } from "@/lib/github";
import { autoHue, hueOf } from "@/lib/color";
import type { Target } from "@/lib/stages";

type P = Ctx<{ id: string }>;
const TARGETS: Target[] = ["web", "ios", "both"];

/** Add a GitHub repository to the board (creates the kban labels in it). */
export const POST = async (req: Request, { params }: P) => {
  const { id } = await params;
  return handle(async () => {
    const a = await access(id, "edit");
    const { full } = await req.json();
    if (!/^[\w.-]+\/[\w.-]+$/.test(full || "")) throw bad("owner/repo を指定してください");
    if (a.board.repos.some((r) => r.full === full)) return;
    const [owner, repo] = full.split("/");
    const { data } = await gh(a.token).repos.get({ owner, repo });
    await ensureLabels(a.token, full);
    a.board.repos.push({ full: data.full_name, name: data.name, target: "web", about: data.description || "", url: homepageUrl(data.homepage), hue: autoHue(a.board.repos.map(hueOf)) });
    await saveBoard(a.board);
  });
};

/** Update a repo's display name, target (web/ios/both) and description for the AI. */
export const PATCH = async (req: Request, { params }: P) => {
  const { id } = await params;
  return handle(async () => {
    const a = await access(id, "edit");
    const { full, name, target, about, url, appUrl, hue } = await req.json();
    const r = a.board.repos.find((x) => x.full === full);
    if (!r) throw bad("このボードにないリポジトリです");
    if (name) r.name = String(name).slice(0, 40);
    if (TARGETS.includes(target)) r.target = target;
    if (hue !== undefined) {
      const h = Number(hue);
      if (!Number.isInteger(h) || h < 0 || h > 359) throw bad("色は 0〜359 で指定してください");
      r.hue = h;
    }
    if (about !== undefined) r.about = String(about).slice(0, 1000);
    for (const [k, v] of [["url", url], ["appUrl", appUrl]] as const) {
      if (v === undefined) continue;
      const t = String(v).trim();
      if (t && !/^https?:\/\/\S+$/.test(t)) throw bad("URL は https:// か http:// で始めてください");
      r[k] = t.slice(0, 500) || undefined;
    }
    await saveBoard(a.board);
  });
};

/** Remove from the board. Issues on GitHub stay. */
export const DELETE = async (req: Request, { params }: P) => {
  const { id } = await params;
  return handle(async () => {
    const a = await access(id, "edit");
    const full = new URL(req.url).searchParams.get("full");
    a.board.repos = a.board.repos.filter((r) => r.full !== full);
    await saveBoard(a.board);
  });
};
