"use client";

import { Fragment, useMemo, useState, useEffect, useRef } from "react";
import { ACTIVE, STAGES, StageId, Card, api, SI, stageName, cssVar, ordered, sortStage, blockersOf, progress, StagesBar } from "./common";
import type { Size } from "@/lib/stages";
import type { Priority } from "@/lib/ai";
import type { RepoSettings } from "@/lib/store";
import { shortFull } from "@/lib/color";
import { QuickAdd } from "./QuickAdd";
import { splitIdea, joinIdea, imageCount } from "@/lib/idea";
import { Shots } from "./Shots";
import { ProgressPanel } from "./Progress";
import { EstimateBox, usedBy } from "./Usage";
import { useClaudeStatus, linked } from "./ClaudeLink";
import { RepoSettingsSheet } from "./RepoSettings";
import { HandoffSheet, startHandoff, type HandoffResult } from "./Handoff";
import { SprintPanel } from "./Sprint";
import { RepoTodo, type Focus } from "./RepoTodo";
import { touchDrag } from "./touchDrag";
import { useRollover } from "./useRollover";
import { addWeeks, weekLabel, weekOf } from "@/lib/sprint";
import { estimate, fmtTokens } from "@/lib/usage";
import type { ClaudeLimits } from "@/lib/limits";
import { collectProposal } from "@/lib/priority";
import type { RunState } from "@/lib/github";

/* ---------------- repo board ---------------- */
/** Actions(kban-plan.yml)の Claude Code が進め方を作っている間。止まった実行で押せなくならないよう 20 分で切る */
const planning = (c: Card) => !!c.planning && Date.now() / 1000 - c.planning < 20 * 60;
const planLabel = (c: Card, busy?: string, idle = "AIで進め方を作る") => (busy === "plan" ? "依頼中…" : planning(c) ? "Claude Code が作成中…" : idle);
type BoardProps = {
  weekLimit?: number; claude?: ClaudeLimits | null; boardId: string; boardName: string; account?: string; focus?: Focus; card?: number | null; canEdit: boolean; isOwner?: boolean; repo: RepoSettings; repos: RepoSettings[]; cards: Card[];
  go: (full: string | null) => void; reload: () => Promise<void>; onChanged?: () => void; toast: (m: string) => void;
};

export function RepoBoard({ weekLimit, claude, boardId, boardName, account, focus = null, card = null, canEdit, isOwner, repo, repos, cards: allCards, go, reload, onChanged, toast }: BoardProps) {
  useRollover(boardId, allCards, canEdit, reload, toast);
  const cards = useMemo(() => allCards.filter((c) => c.repo === repo.full), [allCards, repo.full]);
  const [stage, setStage] = useState<StageId>("backlog");
  const [settings, setSettings] = useState(false);
  const [week, setWeek] = useState(() => weekOf());
  const [openNo, setOpenNo] = useState<number | null>(null);
  const [busy, setBusy] = useState<Record<string, string>>({});
  const [proposal, setProposal] = useState<Priority[] | "loading" | null>(null);
  /** Actions(kban-prioritize.yml)の Claude Code に頼んだ時刻(epoch 秒)。結果は各カードの提案の印として届く */
  const [waitingSince, setWaitingSince] = useState<number | null>(null);
  const fromCards = useMemo(() => collectProposal(cards), [cards]);
  const base = `/api/boards/${boardId}/r/${repo.full}`;

  const by = useMemo(() => {
    const m = Object.fromEntries(STAGES.map((s) => [s.id, sortStage(cards.filter((c) => c.stage === s.id), s.id)])) as Record<StageId, Card[]>;
    // 「次にやる」は、スプリント(週)ごとに並べる。週に入れていないものは最後(未割り当て)。順位は各グループの中で保つ
    const wk = (c: Card) => c.sprint || "9999-99-99";
    m.ready = m.ready.map((c, i) => [c, i] as const).sort((a, b) => wk(a[0]).localeCompare(wk(b[0])) || a[1] - b[1]).map(([c]) => c);
    return m;
  }, [cards]);
  const act = cards.filter((c) => ACTIVE.includes(c.stage));
  const waiting = act.filter((c) => blockersOf(c, cards).length).length;
  const next = by.ready[0] || by.backlog[0];
  const rate = cards.length ? Math.round((cards.reduce((a, c) => a + progress(c), 0) / cards.length) * 100) : 0;
  const open = cards.find((c) => c.number === openNo) || null;
  const opened = useRef<number | null>(null);
  useEffect(() => {
    if (!card || opened.current === card || !cards.some((c) => c.number === card)) return;
    opened.current = card;
    setOpenNo(card); // お知らせから来たカードは、対処の画面を開いた状態にする
  }, [card, cards]);

  async function run(key: string, label: string, fn: () => Promise<unknown>, done: string) {
    setBusy((b) => ({ ...b, [key]: label }));
    try { await fn(); await reload(); onChanged?.(); if (done) toast(done); }
    catch (e) { toast((e as Error).message); }
    finally { setBusy((b) => { const n = { ...b }; delete n[key]; return n; }); }
  }
  const patch = (c: Card, body: Record<string, unknown>, done = "保存しました") => run(String(c.number), "save", () => api(`${base}/cards/${c.number}`, "PATCH", body), done);
  const move = (c: Card, s: StageId) => {
    if (s === "building" && blockersOf(c, cards).length) toast(`先に「${blockersOf(c, cards)[0].title}」が終わっている必要があります`);
    const rank = ordered(s) ? Math.max(0, ...by[s].map((x) => (x.rank < 100000 ? x.rank : 0))) + 1 : undefined;
    return patch(c, { stage: s, rank }, s === "building" ? "Claude Code に渡しました" : `${stageName(s)}に移動しました`);
  };
  /** スプリント(週)に入れる / "" で外す */
  const setSprint = (c: Card, w: string) => c.sprint === w ? Promise.resolve()
    : patch(c, { sprint: w }, w ? `${weekLabel(w)}のスプリントに入れました` : "スプリントから外しました");
  /** カードを別のリポジトリへ移す */
  const moveRepo = (c: Card, to: string, create?: NewRepo) => run(String(c.number), "move", async () => {
    const r = await api<{ repo: string; number: number; setupPr?: string }>(`${base}/cards/${c.number}/move`, "POST", create ? { create } : { to });
    if (create) to = r.repo;
    setOpenNo(null);
    toast(`${to.split("/")[1]} に移しました(#${r.number})`);
  }, "");
  const reorder = (c: Card, to: number) => {
    const list = by[c.stage].filter((x) => x.number !== c.number);
    list.splice(Math.max(0, Math.min(to, list.length)), 0, c);
    return run("order", "order", () => api(`${base}/order`, "POST", { numbers: list.map((x) => x.number) }), "順番を変えました");
  };
  const plan = (c: Card) => run(String(c.number), "plan", async () => {
    const r = await api<{ queued?: boolean }>(`${base}/ai`, "POST", { action: "plan", number: c.number });
    toast(r.queued ? "Claude Code(あなたの契約)が進め方を作っています。1〜2分でカードに反映されます" : "仕様と進め方を作りました");
  }, "");
  const fix = (c: Card, feedback: string) => run(String(c.number), "fix", () => api(`${base}/ai`, "POST", { action: "fix", number: c.number, feedback }), "Claude Code に修正を依頼しました");
  async function prioritize() {
    setProposal("loading");
    try {
      const r = await api<{ items?: Priority[]; queued?: boolean }>(`${base}/ai`, "POST", { action: "prioritize" });
      if (r.queued) { setProposal(null); setWaitingSince(Math.floor(Date.now() / 1000)); toast("Claude Code(あなたの契約)が優先順位を考えています。1〜2分で提案が出ます"); }
      else setProposal(r.items || null);
    } catch (e) { setProposal(null); toast((e as Error).message); }
  }
  // Actions に頼んだ後: 提案がカードに書かれるか、実行が失敗するまで見に行く
  useEffect(() => {
    if (!waitingSince) return;
    if (fromCards && fromCards[0].ts >= waitingSince - 60) { setWaitingSince(null); return; }
    const t = setInterval(async () => {
      await reload();
      const { run } = await api<{ run: RunState }>(`${base}/ai`).catch(() => ({ run: null as RunState }));
      if (run && run.status === "completed" && run.conclusion !== "success" && Date.parse(run.createdAt) / 1000 >= waitingSince - 60) {
        setWaitingSince(null);
        toast(`優先順位を作れませんでした。Actions の実行ログを確認してください: ${run.url}`);
      } else if (Date.now() / 1000 - waitingSince > 20 * 60) setWaitingSince(null);
    }, 8000);
    return () => clearInterval(t);
  }, [waitingSince, fromCards, base, reload, toast]);
  /** カードに書かれた提案の印を消す(採用・取り消しのあと) */
  const dismissProposal = () => api(`${base}/ai`, "POST", { action: "dismiss" });
  const shown = Array.isArray(proposal) ? proposal : fromCards;
  async function applyProposal(items: Priority[]) {
    const stored = !Array.isArray(proposal);
    setProposal(null);
    // backlog and ready keep their own lanes; each lane takes the proposed relative order
    const order = (s: StageId) => items.filter((x) => by[s].some((c) => c.number === x.number));
    await run("order", "order", async () => {
      for (const s of ["ready", "backlog"] as StageId[]) {
        const o = order(s);
        if (o.length) await api(`${base}/order`, "POST", { numbers: o.map((x) => x.number), items: o });
      }
      if (stored) await dismissProposal();
    }, "提案の順番にしました");
  }
  async function add(memo: string, files: File[]) {
    const form = new FormData();
    form.set("memo", memo);
    files.forEach((f) => form.append("images", f));
    await run("add", "add", async () => {
      const r = await fetch(`${base}/cards`, { method: "POST", body: form });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
    }, "バックログに追加しました");
    setStage("backlog");
  }

  const [handoff, setHandoff] = useState<{ title: string; r: HandoffResult; copied: boolean } | null>(null);
  /** 手元の Claude で進める: 進行中にして、指示をコピーする(ドロップ/タップの操作の中で呼ぶ) */
  async function local(c: Card) {
    if (blockersOf(c, cards).length) toast(`先に「${blockersOf(c, cards)[0].title}」が終わっている必要があります`);
    setBusy((b) => ({ ...b, [c.number]: "local" }));
    const { result, copied } = startHandoff(`${base}/cards/${c.number}/handoff`);
    try {
      const r = await result;
      setHandoff({ title: c.title, r, copied: await copied });
      setOpenNo(null);
      await reload();
    } catch (e) { toast((e as Error).message); }
    finally { setBusy((b) => { const n = { ...b }; delete n[c.number]; return n; }); }
  }
  const complete = (c: Card, summary: string, followups?: string[]) =>
    run(String(c.number), "complete", async () => {
      const r = await api<{ followups: number[] }>(`${base}/cards/${c.number}/complete`, "POST", { summary, followups });
      if (r.followups.length) toast(`確認に進めました。フォローアップ ${r.followups.length} 件をバックログに追加しました`);
    }, "確認に進めました");

  const [dragNo, setDragNo] = useState<number | null>(null);
  const drop = (s: StageId, overNo?: number) => {
    const c = cards.find((x) => x.number === dragNo); setDragNo(null);
    if (c) dropCard(c, s, overNo);
  };
  const dropSprint = () => { const c = cards.find((x) => x.number === dragNo); setDragNo(null); if (c) setSprint(c, week); };
  /** 指で動かしたカードを落とした先(data-drop): "sprint:週" / "lane:工程" / "card:番号" */
  const touchDrop = (c: Card, target: string) => {
    const [kind, v] = target.split(":");
    if (kind === "sprint") setSprint(c, v);
    else if (kind === "lane") dropCard(c, v as StageId);
    else if (kind === "card") { const o = cards.find((x) => x.number === Number(v)); if (o) dropCard(c, o.stage, o.number); }
  };
  function dropCard(c: Card, s: StageId, overNo?: number) {
    if (c.stage !== s) { if (s === "building" && (c.stage === "backlog" || c.stage === "ready")) local(c); else move(c, s); return; }
    if (ordered(s) && overNo !== undefined && overNo !== c.number) reorder(c, by[s].filter((x) => x.number !== c.number).findIndex((x) => x.number === overNo));
  }

  return (
    <>
      <header>
        <div className="crumb">
          <a className="logo" href="#" aria-label="ボード一覧へ" style={{ color: "inherit", textDecoration: "none" }}><b>K</b>ban</a>
          <span className="sep">/</span>
          <button type="button" className="btn ghost" onClick={() => go(null)}>{boardName}</button>
          <span className="sep">/</span>
          <select value={repo.full} onChange={(e) => go(e.target.value)} aria-label="リポジトリを切り替え">
            {repos.map((r) => <option key={r.full} value={r.full}>{r.name}</option>)}
          </select>
        </div>
        <span className="chip mono">{shortFull(repo.full, account)}</span>
        {repo.about && <p className="repo-lead">{repo.about}</p>}
        {!canEdit && <span className="chip">見るだけ</span>}
        <div className="spacer" />
        {canEdit && <button className="btn small" onClick={() => setSettings(true)}>設定</button>}
        <a className="btn small" href={`https://github.com/${repo.full}/issues?q=label%3Akban`} target="_blank" rel="noreferrer">GitHub の Issue</a>
      </header>

      {settings && <RepoSettingsSheet isOwner={!!isOwner} boardId={boardId} repo={repo} onClose={() => setSettings(false)} reload={async () => { await reload(); }} toast={toast} onRemoved={() => go(null)} />}
      {canEdit && <QuickAdd placeholder={`${repo.name} で次に作りたいことを書く…`} busy={!!busy.add} onAdd={add} />}

      <div className="summary">
        <div className="sum next">
          <span className="lbl">次にやる</span>
          {next ? <>
            <span className="t">{next.title}</span>
            <span className="note">{next.reason || (next.stage === "ready" ? "仕様と進め方ができています" : "まず仕様と進め方を作りましょう")}</span>
            <div className="btns">{!canEdit ? null : next.stage === "ready"
              ? <button className="btn small primary" onClick={() => setOpenNo(next.number)}>AIに渡す</button>
              : <button className="btn small primary" disabled={!!busy[next.number] || planning(next)} onClick={() => plan(next)}>{planLabel(next, busy[next.number])}</button>}</div>
          </> : <span className="note">バックログにアイデアを書き込むと、ここに次の一手が出ます</span>}
        </div>
        <div className="sum"><span className="lbl">並行して進行中</span><span className="big">{act.length}<small className="note"> / WIP 3</small></span>
          <span className="note">{waiting ? `${waiting}件が前提待ち` : act.length > 3 ? "多すぎます。絞りましょう" : "同時に進めるのは3件まで"}</span></div>
        <div className="sum"><span className="lbl">どこまで終わったか</span><span className="big">{rate}<small className="note">%</small></span><StagesBar list={cards} /><span className="note">完了 {by.done.length} / 全 {cards.length} 件</span></div>
      </div>

      <RepoTodo cards={cards} focus={focus} onOpen={(c) => setOpenNo(c.number)} />

      <SprintPanel week={week} setWeek={setWeek} all={allCards} repo={repo.full} limit={weekLimit} claude={claude} canEdit={canEdit}
        onOpen={(c) => setOpenNo(c.number)} onRemove={(c) => setSprint(c, "")} onDrop={dropSprint} />

      <div className="strip-scroll"><div className="strip">
        {STAGES.map((s, i) => {
          const n = by[s.id].length; const wip = "wip" in s ? s.wip : 0;
          return (
            <span key={s.id} style={{ display: "contents" }}>
              {i > 0 && <span className="arrow" aria-hidden>›</span>}
              <button type="button" className="st" style={cssVar(s.id)} aria-pressed={stage === s.id} onClick={() => setStage(s.id)}>
                <span className="dot" />{s.name}<span className={`n ${wip && n > wip ? "wip" : ""}`}>{n}{wip ? `/${wip}` : ""}</span>
              </button>
            </span>
          );
        })}
      </div></div>

      {(proposal === "loading" || waitingSince) && <div className="proposal"><h1>AIが優先順位を考えています…</h1>{waitingSince && <span className="note">GitHub Actions の Claude Code(あなたの契約)で考えています。1〜2分で提案が出ます</span>}</div>}
      {shown && !waitingSince && (
        <div className="proposal">
          <div className="btns" style={{ justifyContent: "space-between" }}><h1>AIの提案: この順番で進める</h1>
            <div className="btns"><button className="btn small primary" disabled={!!busy.order || !canEdit} onClick={() => applyProposal(shown)}>この順番にする</button>
              <button className="btn small" disabled={!!busy.order || !canEdit} onClick={() => Array.isArray(proposal) ? setProposal(null) : run("order", "order", dismissProposal, "提案を取り消しました")}>やめる</button></div></div>
          <ol>{shown.map((x) => {
            const c = cards.find((y) => y.number === x.number); if (!c) return null;
            const deps = x.dependsOn.map((n) => cards.find((y) => y.number === n)).filter(Boolean) as Card[];
            return <li key={x.number}><b>{c.title}</b> {x.size && <span className="chip">{x.size}</span>} {x.parallel && <span className="chip par">並行可</span>}
              <small>{x.reason}{deps.length ? ` · 前提: ${deps.map((d) => d.title).join("、")}` : ""}</small></li>;
          })}</ol>
        </div>
      )}

      <div className="board-scroll"><div className="board">
        {STAGES.map((s) => (
          <section key={s.id} className={`lane ${stage === s.id ? "active" : ""}`} style={cssVar(s.id)} data-drop={canEdit ? `lane:${s.id}` : undefined}
            onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); drop(s.id); }}>
            <h2>{s.name}<span className="n">{by[s.id].length}{"wip" in s ? ` / ${s.wip}` : ""}</span></h2>
            <div className="hint">{s.hint}
              {s.id === "backlog" && canEdit && <button className="btn icon" disabled={by.backlog.length + by.ready.length < 2 || proposal === "loading" || !!waitingSince} onClick={prioritize}>AIで優先順位</button>}</div>
            {by[s.id].length === 0 && <div className="empty">{s.id === "backlog" ? "上の欄から書き込む" : "まだありません"}</div>}
            {by[s.id].map((c, i) => <Fragment key={c.id}>
              {s.id === "ready" && by.ready.some((x) => x.sprint) && (i === 0 || (by.ready[i - 1].sprint || "") !== (c.sprint || "")) && (
                <div className="note" style={{ margin: "8px 0 4px", fontWeight: 600 }}>
                  {c.sprint ? `${weekLabel(c.sprint)}のスプリント` : "未割り当て"}({by.ready.filter((x) => (x.sprint || "") === (c.sprint || "")).length})
                </div>
              )}
              <CardView key={c.id} canEdit={canEdit} c={c} i={i} n={by[s.id].length} all={cards} busy={busy[c.number]}
              onOpen={() => setOpenNo(c.number)} onPlan={() => plan(c)} onMove={(d) => reorder(c, i + d)}
              onDragStart={() => setDragNo(c.number)} onDropOn={() => drop(s.id, c.number)} onTouchDrop={(t) => touchDrop(c, t)} />
            </Fragment>)}
          </section>
        ))}
      </div></div>

      {handoff && <HandoffSheet title={handoff.title} r={handoff.r} copied={handoff.copied} onClose={() => setHandoff(null)} toast={toast} />}
      {open && <Sheet imgBase={`${base}/img`} base={base} weekLimit={weekLimit} setSprint={setSprint} repos={repos} moveRepo={moveRepo} boardCards={allCards} canEdit={canEdit} key={`${open.id}:${open.updatedAt}`} c={open} all={cards} busy={busy[open.number]} onClose={() => setOpenNo(null)} move={move} patch={patch} plan={plan} fix={fix} local={local} complete={complete} />}
    </>
  );
}

function CardView({ canEdit, c, i, n, all, busy, onOpen, onPlan, onMove, onDragStart, onDropOn, onTouchDrop }: {
  canEdit: boolean; c: Card; i: number; n: number; all: Card[]; busy?: string; onOpen: () => void; onPlan: () => void; onMove: (d: number) => void; onDragStart: () => void; onDropOn: () => void;
  onTouchDrop: (target: string) => void;
}) {
  const ord = ordered(c.stage);
  const edit = canEdit;
  const bl = blockersOf(c, all);
  const sd = c.steps.filter((s) => s.done).length;
  const pct = Math.round(progress(c) * 100);
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  return (
    <article className="card" tabIndex={0} draggable={edit} style={cssVar(c.stage)} onClick={onOpen} onKeyDown={(e) => e.key === "Enter" && onOpen()}
      data-drop={edit ? `card:${c.number}` : undefined} onTouchStart={edit ? (e) => touchDrag(e, c.title, onTouchDrop) : undefined}
      onDragStart={(e) => { e.dataTransfer.setData("text/plain", String(c.number)); onDragStart(); }}
      onDragOver={(e) => { e.preventDefault(); e.currentTarget.classList.add("dragover"); }}
      onDragLeave={(e) => e.currentTarget.classList.remove("dragover")}
      onDrop={(e) => { e.preventDefault(); e.stopPropagation(); e.currentTarget.classList.remove("dragover"); onDropOn(); }}>
      <div className="top">
        {ord && <span className={`rank ${i === 0 ? "first" : ""}`}>{i + 1}</span>}
        <div className="t">{c.title}</div>
        {ord && edit && <div className="ord" onClick={stop}>
          <button className="btn icon" disabled={i === 0} onClick={() => onMove(-1)} aria-label="上へ">▲</button>
          <button className="btn icon" disabled={i === n - 1} onClick={() => onMove(1)} aria-label="下へ">▼</button>
        </div>}
      </div>
      <div className="meta">
        {c.size && <span className="chip">{c.size}</span>}
        {imageCount(c.idea) > 0 && <span className="chip" title="スクリーンショット">📷 {imageCount(c.idea)}</span>}
        {c.sprint && c.stage !== "done" && <span className="chip wk" title="スプリント(週)">{weekLabel(c.sprint)}</span>}
        {c.steps.length > 0 && <span className="chip">進め方 {sd}/{c.steps.length}</span>}
        {(c.stage === "testing" || c.stage === "verifying") && c.criteria.length > 0 && <span className="chip">受入 {c.criteria.filter((x) => x.done).length}/{c.criteria.length}</span>}
        {bl.length ? <span className="chip wait" title={bl.map((x) => x.title).join("、")}>前提待ち {bl.length}</span> : c.parallel && ord ? <span className="chip par">並行可</span> : null}
        <span className="chip mono">#{c.number}</span>
      </div>
      {!ord && c.stage !== "done" && <div className="prog"><i style={{ width: `${pct}%`, background: "var(--c)" }} /></div>}
      {c.stage === "backlog" && (busy === "plan" || planning(c)) ? <div className="note" onClick={stop}>{planLabel(c, busy)}</div> : null}
      {busy && busy !== "plan" && <div className="note">更新中…</div>}
    </article>
  );
}

function Sheet({ repos, moveRepo, local, complete, imgBase, base, weekLimit, setSprint, boardCards, canEdit, c, all, busy, onClose, move, patch, plan, fix }: {
  repos: RepoSettings[]; moveRepo: (c: Card, to: string, create?: NewRepo) => Promise<void>;
  local: (c: Card) => Promise<void>; complete: (c: Card, summary: string, followups?: string[]) => Promise<void>; imgBase: string; base: string; weekLimit?: number; setSprint: (c: Card, w: string) => Promise<void>; boardCards: Card[]; canEdit: boolean; c: Card; all: Card[]; busy?: string; onClose: () => void;
  move: (c: Card, s: StageId) => Promise<void>; patch: (c: Card, b: Record<string, unknown>, done?: string) => Promise<void>;
  plan: (c: Card) => Promise<void>; fix: (c: Card, feedback: string) => Promise<void>;
}) {
  const [f, setF] = useState({
    title: c.title, idea: splitIdea(c.idea, imgBase).text, spec: c.spec, prompt: c.prompt,
    steps: c.steps.map((x) => x.text).join("\n"), criteria: c.criteria.map((x) => x.text).join("\n"),
  });
  const { text: ideaText, images: shots, md: shotMd } = splitIdea(c.idea, imgBase);
  const [feedback, setFeedback] = useState("");
  const [extra, setExtra] = useState("");
  const [cs] = useClaudeStatus(base);
  const handOff = () => {
    // 追加の指示は「Claude Codeへの指示」の末尾に足してから渡す(Issue 本文に残るので Claude Code が読む)
    if (extra.trim()) patch(c, { prompt: `${f.prompt}\n\n追加の指示: ${extra.trim()}`, stage: "building" }, "Claude Code に渡しました");
    else move(c, "building");
  };
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === "Escape" && onClose(); window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);

  const lines = (s: string, prev: { text: string; done: boolean }[]) => s.split("\n").map((t) => t.trim()).filter(Boolean).map((text) => ({ text, done: prev.find((p) => p.text === text)?.done ?? false }));
  const dirty = f.title !== c.title || f.idea !== ideaText || f.spec !== c.spec || f.prompt !== c.prompt || f.steps !== c.steps.map((x) => x.text).join("\n") || f.criteria !== c.criteria.map((x) => x.text).join("\n");
  const save = () => patch(c, { title: f.title, idea: joinIdea(f.idea, shotMd), spec: f.spec, prompt: f.prompt, steps: lines(f.steps, c.steps), criteria: lines(f.criteria, c.criteria) });
  const toggle = (k: "steps" | "criteria", i: number) => patch(c, { [k]: c[k].map((x, j) => (j === i ? { ...x, done: !x.done } : x)) });
  const bl = blockersOf(c, all);
  const others = all.filter((x) => x.number !== c.number && x.stage !== "done");
  const checklist = (k: "steps" | "criteria", empty: string) => (
    <ul className="checks">
      {c[k].length === 0 && <li className="note">{empty}</li>}
      {c[k].map((x, i) => <li key={i}><input type="checkbox" id={`${k}${i}`} checked={x.done} disabled={!!busy} onChange={() => toggle(k, i)} /><label htmlFor={`${k}${i}`}>{x.text}</label></li>)}
    </ul>
  );

  let action: React.ReactNode;
  switch (c.stage) {
    case "backlog": action = <>
      <h3>1. 仕様と進め方を決める</h3>
      <p className="note">AI がアイデアを仕様・進め方・受入条件・Claude Code への指示にまとめ、Issue に書き込んで「次にやる」に移します。</p>
      <div className="btns"><button className="btn primary" disabled={!!busy || planning(c)} onClick={() => plan(c)}>{planLabel(c, busy)}</button><button className="btn" disabled={!!busy} onClick={() => move(c, "ready")}>手で書いて次にやるへ</button><button className="btn" disabled={!!busy} onClick={() => local(c)}>手元のClaudeで進める</button></div>
    </>; break;
    case "ready": action = <>
      <h3>2. Claude Code に渡す</h3>
      {bl.length > 0 && <p className="err">前提がまだ終わっていません: {bl.map((x) => x.title).join("、")}</p>}
      <p className="note">Issue に <code>claude</code> ラベルを付けます。GitHub Actions の Claude Code が実装を始め、PR を作ります。</p>
      {cs && !linked(cs) && <p className="err">このリポジトリは Claude Code と未連携です({!cs.workflows ? "ワークフロー" : "認証"}が未設定)。ボードのリポジトリ設定の「Claude Code 連携」で設定してください。</p>}
      <EstimateBox card={c} all={boardCards} />
      <div className="field"><label htmlFor="extra">追加の指示(任意)</label><textarea id="extra" value={extra} onChange={(e) => setExtra(e.target.value)} placeholder="例: まず既存のテストを読んでから。UI は変えない" /></div>
      <div className="btns"><button className="btn primary" disabled={!!busy} onClick={handOff}>AIに渡す</button><button className="btn" disabled={!!busy} onClick={() => local(c)}>手元のClaudeで進める</button></div>
    </>; break;
    case "building": action = <>
      <h3>3. {c.runner === "local" ? "進行中(手元の Claude)" : "AI実装中"}</h3>
      {c.runner === "local"
        ? <>
            <p className="note">Claude での作業が終わると、Claude が kban に報告して、このカードが「確認」に進みます(スプリントからは外れます)。報告されなかったときは、Claude の最後の報告を貼って進められます。</p>
            <div className="btns"><button className="btn" disabled={!!busy} onClick={() => local(c)}>指示をもう一度コピー</button></div>
            <CompleteForm c={c} busy={busy} complete={complete} />
          </>
        : <><p className="note">PR が開くと自動で「テスト」に進みます。</p>
      <ProgressPanel base={base} number={c.number} active /></>}
      {c.tokens ? <p className="note">ここまでの使用量: {usedBy(c)}</p> : null}
      <div className="btns"><a className="btn" href={c.url} target="_blank" rel="noreferrer">Issue を開く</a>{c.pr && <a className="btn" href={c.pr} target="_blank" rel="noreferrer">PR を開く</a>}</div>
    </>; break;
    case "testing": case "verifying": action = <>
      <h3>{c.stage === "testing" ? "4. テスト" : "6. 確認"}</h3>
      <ProgressPanel base={base} number={c.number} active={false} />
      <div className="btns">
        {c.pr && <a className="btn" href={c.pr} target="_blank" rel="noreferrer">PR を開く</a>}
        {c.preview && (/^https?:/.test(c.preview) ? <a className="btn" href={c.preview} target="_blank" rel="noreferrer">プレビューを開く</a> : <span className="chip">{c.preview}</span>)}
      </div>
      {checklist("criteria", "受入条件がありません")}
      <div className="field"><label htmlFor="fb">指摘(差し戻すとき)</label><textarea id="fb" value={feedback} onChange={(e) => setFeedback(e.target.value)} placeholder="例: 横向きでボタンが切れる" /></div>
      <div className="btns">
        {c.stage === "testing"
          ? <button className="btn primary" disabled={!!busy} onClick={() => move(c, "deploying")}>合格 → デプロイへ</button>
          : <button className="btn primary" disabled={!!busy} onClick={() => move(c, "done")}>OK → 完了(Issue を閉じる)</button>}
        <button className="btn" disabled={!!busy} onClick={() => fix(c, feedback)}>{busy === "fix" ? "依頼中…" : "AIに差し戻す"}</button>
      </div>
      <p className="note">差し戻すと、PR に <code>@claude</code> 付きの修正指示をコメントします。</p>
    </>; break;
    case "deploying": action = <>
      <h3>5. デプロイ</h3><p className="note">Web はプレビューのデプロイ、iOS は TestFlight へのアップロードが終わると「確認」に進みます。</p>
      <ProgressPanel base={base} number={c.number} active={false} />
      <div className="btns">{c.pr && <a className="btn" href={c.pr} target="_blank" rel="noreferrer">PR を開く</a>}<button className="btn" disabled={!!busy} onClick={() => move(c, "verifying")}>手動で確認へ</button></div>
    </>; break;
    default: action = <><h3>完了</h3><a className="btn" href={c.url} target="_blank" rel="noreferrer">Issue を開く</a></>;
  }

  return (
    <div className="scrim" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <aside className="sheet" role="dialog" aria-modal="true" aria-label="カードの詳細" style={cssVar(c.stage)}>
        <div className="sheet-h"><input value={f.title} readOnly={!canEdit} onChange={set("title")} aria-label="タイトル" /><button className="btn small ghost" onClick={onClose}>閉じる</button></div>
        <div className="meta"><span className="stagepill" style={cssVar(c.stage)}>{stageName(c.stage)}</span><span className="chip mono">#{c.number}</span><span className="note">進み具合 {Math.round(progress(c) * 100)}%</span></div>
        <fieldset disabled={!canEdit} style={{ border: 0, padding: 0, margin: 0, minWidth: 0, display: "flex", flexDirection: "column", gap: 14 }}>
        {!canEdit && <p className="note">このボードは見るだけの権限です。</p>}
        <div className="section act">{action}</div>
        <div className="section"><h3>進め方</h3>{checklist("steps", "まだありません。AI で作るか、下の欄に1行ずつ書きます")}</div>
        <RepoField c={c} repos={repos} busy={busy} moveRepo={moveRepo} />
        <div className="row3">
          <div className="field"><label htmlFor="stg">工程</label><select id="stg" value={c.stage} disabled={!!busy} onChange={(e) => move(c, e.target.value as StageId)}>{STAGES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
          <div className="field"><label htmlFor="size">サイズ</label><select id="size" value={c.size} disabled={!!busy} onChange={(e) => patch(c, { size: e.target.value as Size })}><option value="">未定</option><option value="S">S 半日</option><option value="M">M 1〜2日</option><option value="L">L 3日〜</option></select></div>
          <div className="field"><label htmlFor="tgt">対象</label><select id="tgt" value={c.target} disabled={!!busy} onChange={(e) => patch(c, { target: e.target.value })}><option value="web">Web</option><option value="ios">iOS</option><option value="both">iOS+Web</option></select></div>
        </div>
        <SprintField c={c} all={boardCards} weekLimit={weekLimit} busy={busy} setSprint={setSprint} />
        <div className="field"><label>前提(先に終わっている必要があるもの)</label><div className="deps">
          {others.length ? others.map((o) => (
            <label key={o.number}><input type="checkbox" disabled={!!busy} checked={c.dependsOn.includes(o.number)}
              onChange={(e) => patch(c, { dependsOn: e.target.checked ? [...c.dependsOn, o.number] : c.dependsOn.filter((n) => n !== o.number) })} /> #{o.number} {o.title} <span className="note">{stageName(o.stage)}</span></label>
          )) : <span className="note">他のタスクはありません</span>}
        </div></div>
        <div className="field"><label htmlFor="idea">アイデア</label><textarea id="idea" value={f.idea} onChange={set("idea")} />
          <Shots urls={shots} /></div>
        <div className="field"><label htmlFor="spec">仕様</label><textarea id="spec" style={{ minHeight: 100 }} value={f.spec} onChange={set("spec")} /></div>
        <div className="field"><label htmlFor="steps">進め方(1行に1ステップ)</label><textarea id="steps" value={f.steps} onChange={set("steps")} /></div>
        <div className="field"><label htmlFor="crit">受入条件(1行に1つ)</label><textarea id="crit" value={f.criteria} onChange={set("criteria")} /></div>
        <div className="field"><label htmlFor="prompt">Claude Code への指示</label><textarea id="prompt" className="code" value={f.prompt} onChange={set("prompt")} /></div>
        <div className="btns">
          <button className="btn primary" disabled={!dirty || !!busy} onClick={save}>Issue に保存</button>
          {c.stage !== "backlog" && c.stage !== "done" && <button className="btn" disabled={!!busy || planning(c)} onClick={() => plan(c)}>{planLabel(c, busy, "AIで作り直す")}</button>}
          <a className="btn" href={c.url} target="_blank" rel="noreferrer">Issue を開く</a>
        </div>
        </fieldset>
      </aside>
    </div>
  );
}

/** Claude の最後の報告を貼って、実装の終わりとして「確認」に進める。フォローアップは AI が取り出して新しいアイデアにする(下の欄で直接書いてもよい) */
function CompleteForm({ c, busy, complete }: { c: Card; busy?: string; complete: (c: Card, summary: string, followups?: string[]) => Promise<void> }) {
  const [summary, setSummary] = useState("");
  const [follow, setFollow] = useState("");
  const lines = follow.split("\n").map((x) => x.trim()).filter(Boolean);
  return (
    <div className="field">
      <label htmlFor="sum">Claude の報告(貼り付け)</label>
      <textarea id="sum" value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="変更の要約、PR の URL、残った課題など" />
      <label htmlFor="fol">フォローアップ(1行1件。空なら報告から AI が取り出す)</label>
      <textarea id="fol" value={follow} onChange={(e) => setFollow(e.target.value)} placeholder="例: 横向きのときのテストを足す" />
      <div className="btns"><button className="btn primary" disabled={!!busy} onClick={() => complete(c, summary, lines.length ? lines : undefined)}>{busy === "complete" ? "確認に進めています…" : "実装が終わった → 確認へ(フォローアップは新しいアイデアに)"}</button></div>
    </div>
  );
}

/** カードの詳細: どの週のスプリントに入れるか(ドラッグの代わりにも使える)と、週の上限に対する目安 */
function SprintField({ c, all, weekLimit, busy, setSprint }: { c: Card; all: Card[]; weekLimit?: number; busy?: string; setSprint: (c: Card, w: string) => Promise<void> }) {
  const cur = weekOf();
  const weeks = [cur, addWeeks(cur, 1), addWeeks(cur, 2)];
  if (c.sprint && !weeks.includes(c.sprint)) weeks.unshift(c.sprint);
  const e = estimate(c, all);
  return (
    <div className="field"><label htmlFor="spr">スプリント(週)</label>
      <select id="spr" value={c.sprint || ""} disabled={!!busy} onChange={(ev) => setSprint(c, ev.target.value)}>
        <option value="">入れない</option>
        {weeks.map((w) => <option key={w} value={w}>{weekLabel(w)}({w.slice(5).replace("-", "/")}〜)</option>)}
      </select>
      <span className="note">目安 約 {fmtTokens(e.tokens)} トークン{weekLimit ? ` = 週の上限の ${Math.round((e.tokens / weekLimit) * 100)}%` : "(ボード設定で週の上限を入れると % が出ます)"}</span>
    </div>
  );
}

/**
 * ボード画面(全リポジトリ)からタスクを押したとき、その画面の上でタスク詳細を開く。
 * 操作はリポジトリ画面(RepoBoard)と同じ API で、カードのリポジトリに対して行う。
 */
export function BoardCardSheet({ repos, boardId, open, allCards, canEdit, weekLimit, reload, toast, onClose }: {
  repos: RepoSettings[]; boardId: string; open: { repo: string; number: number } | null; allCards: Card[]; canEdit: boolean; weekLimit?: number;
  reload: () => Promise<void>; toast: (m: string) => void; onClose: () => void;
}) {
  const [busy, setBusy] = useState<Record<string, string>>({});
  const [handoff, setHandoff] = useState<{ title: string; r: HandoffResult; copied: boolean } | null>(null);
  const cards = useMemo(() => allCards.filter((c) => c.repo === open?.repo), [allCards, open?.repo]);
  const c = open ? cards.find((x) => x.number === open.number) || null : null;
  const base = `/api/boards/${boardId}/r/${open?.repo}`;

  async function run(key: string, label: string, fn: () => Promise<unknown>, done: string) {
    setBusy((b) => ({ ...b, [key]: label }));
    try { await fn(); await reload(); if (done) toast(done); }
    catch (e) { toast((e as Error).message); }
    finally { setBusy((b) => { const n = { ...b }; delete n[key]; return n; }); }
  }
  const patch = (x: Card, body: Record<string, unknown>, done = "保存しました") => run(String(x.number), "save", () => api(`${base}/cards/${x.number}`, "PATCH", body), done);
  const move = (x: Card, s: StageId) => {
    if (s === "building" && blockersOf(x, cards).length) toast(`先に「${blockersOf(x, cards)[0].title}」が終わっている必要があります`);
    const rank = ordered(s) ? Math.max(0, ...cards.filter((y) => y.stage === s).map((y) => (y.rank < 100000 ? y.rank : 0))) + 1 : undefined;
    return patch(x, { stage: s, rank }, s === "building" ? "Claude Code に渡しました" : `${stageName(s)}に移動しました`);
  };
  const setSprint = (x: Card, w: string) => x.sprint === w ? Promise.resolve()
    : patch(x, { sprint: w }, w ? `${weekLabel(w)}のスプリントに入れました` : "スプリントから外しました");
  const plan = (x: Card) => run(String(x.number), "plan", async () => {
    const r = await api<{ queued?: boolean }>(`${base}/ai`, "POST", { action: "plan", number: x.number });
    toast(r.queued ? "Claude Code(あなたの契約)が進め方を作っています。1〜2分でカードに反映されます" : "仕様と進め方を作りました");
  }, "");
  const fix = (x: Card, feedback: string) => run(String(x.number), "fix", () => api(`${base}/ai`, "POST", { action: "fix", number: x.number, feedback }), "Claude Code に修正を依頼しました");
  async function local(x: Card) {
    if (blockersOf(x, cards).length) toast(`先に「${blockersOf(x, cards)[0].title}」が終わっている必要があります`);
    setBusy((b) => ({ ...b, [x.number]: "local" }));
    const { result, copied } = startHandoff(`${base}/cards/${x.number}/handoff`);
    try {
      const r = await result;
      setHandoff({ title: x.title, r, copied: await copied });
      onClose();
      await reload();
    } catch (e) { toast((e as Error).message); }
    finally { setBusy((b) => { const n = { ...b }; delete n[x.number]; return n; }); }
  }
  const moveRepo = (x: Card, to: string, create?: NewRepo) => run(String(x.number), "move", async () => {
    const r = await api<{ repo: string; number: number; setupPr?: string }>(`${base}/cards/${x.number}/move`, "POST", create ? { create } : { to });
    if (create) to = r.repo;
    onClose();
    toast(`${to.split("/")[1]} に移しました(#${r.number})`);
  }, "");
  const complete = (x: Card, summary: string, followups?: string[]) =>
    run(String(x.number), "complete", async () => {
      const r = await api<{ followups: number[] }>(`${base}/cards/${x.number}/complete`, "POST", { summary, followups });
      if (r.followups.length) toast(`確認に進めました。フォローアップ ${r.followups.length} 件をバックログに追加しました`);
    }, "確認に進めました");

  return (
    <>
      {c && <Sheet imgBase={`${base}/img`} base={base} weekLimit={weekLimit} setSprint={setSprint} repos={repos} moveRepo={moveRepo} boardCards={allCards} canEdit={canEdit} key={`${c.id}:${c.updatedAt}`}
        c={c} all={cards} busy={busy[c.number]} onClose={onClose} move={move} patch={patch} plan={plan} fix={fix} local={local} complete={complete} />}
      {handoff && <HandoffSheet title={handoff.title} r={handoff.r} copied={handoff.copied} onClose={() => setHandoff(null)} toast={toast} />}
    </>
  );
}

/** カードのリポジトリを変える。移せるのは「バックログ」「次にやる」のカードだけ(同じオーナーのリポジトリへ) */
type NewRepo = { name: string; description?: string; private: boolean };

function RepoField({ c, repos, busy, moveRepo }: { c: Card; repos: RepoSettings[]; busy?: string; moveRepo: (c: Card, to: string, create?: NewRepo) => Promise<void> }) {
  const [to, setTo] = useState(c.repo);
  const [name, setName] = useState("");
  const [pub, setPub] = useState(false);
  const movable = c.stage === "backlog" || c.stage === "ready";
  return (
    <div className="field"><label htmlFor="rp">リポジトリ</label>
      <div className="btns">
        <select id="rp" value={to} disabled={!!busy || !movable} onChange={(e) => setTo(e.target.value)} style={{ flex: 1, minWidth: 0 }}>
          {repos.map((r) => <option key={r.full} value={r.full}>{r.name}({r.full})</option>)}
        </select>
        <button type="button" className="btn" disabled={!!busy || !movable || to === c.repo} onClick={() => { if (confirm(`このカードを ${to} に移します。Issue 番号は移し先の新しい番号になります。`)) moveRepo(c, to); }}>{busy === "move" ? "移動中…" : "移す"}</button>
      </div>
      {movable && (
        <details style={{ marginTop: 8 }}>
          <summary>新しいリポジトリにする</summary>
          <div className="btns" style={{ marginTop: 6 }}>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="リポジトリ名 例: my-app" style={{ flex: 1, minWidth: 0 }} aria-label="新しいリポジトリ名" />
            <button type="button" className="btn primary" disabled={!!busy || !name.trim()} onClick={() => { if (confirm(`GitHub に ${name.trim()} を${pub ? "公開" : "非公開"}で作り、このカードを最初のタスクにします(持ち主のみ)。`)) moveRepo(c, "", { name: name.trim(), description: c.title, private: !pub }); }}>作って移す</button>
          </div>
          <label className="note"><input type="checkbox" checked={pub} onChange={(e) => setPub(e.target.checked)} /> 公開する(既定は非公開)</label>
          <span className="note"> ボードにも追加し、Claude Code 連携の PR も作ります</span>
        </details>
      )}
      <span className="note">{movable ? "GitHub の Issue ごと移します(履歴・コメント・画像も引き継ぎます。前提は外れます)" : "移せるのは「バックログ」「次にやる」のカードだけです(進行中は PR などがあるため)"}</span>
    </div>
  );
}
