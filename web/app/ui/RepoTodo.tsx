"use client";

import { useEffect, useRef } from "react";
import { Card, STAGES, ago, stageName } from "./common";
import { parseCheck } from "@/lib/check";

export type Focus = "running" | "review" | null;
const RUNNING = ["building", "testing", "deploying"];
const issue = (c: Card) => <a href={c.url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>#{c.number}</a>;

/**
 * いまやること: 「要確認」(自分が見て OK / 差し戻しを決めるもの + 定期チェックが見つけたずれ)と
 * 「実行中」(AI・Actions が進めているもの)。スタート画面の数を押すと、ここへ来て該当の欄が光る。
 */
export function RepoTodo({ cards, focus, onOpen }: { cards: Card[]; focus: Focus; onOpen: (c: Card) => void }) {
  const review = cards.filter((c) => c.stage === "verifying");
  const stuck = cards.filter((c) => c.stage !== "verifying" && c.stage !== "done" && parseCheck(c.check));
  const running = cards.filter((c) => RUNNING.includes(c.stage));
  const rv = useRef<HTMLDivElement>(null), rn = useRef<HTMLDivElement>(null);
  useEffect(() => { (focus === "review" ? rv : focus === "running" ? rn : null)?.current?.scrollIntoView({ block: "start", behavior: "smooth" }); }, [focus]);
  if (!review.length && !stuck.length && !running.length) return null;

  const row = (c: Card, note: React.ReactNode, action: string) => (
    <div key={c.id} className="todo-row" role="button" tabIndex={0} onClick={() => onOpen(c)} onKeyDown={(e) => e.key === "Enter" && onOpen(c)}>
      <div className="todo-main"><b>{c.title}</b> {issue(c)}<span className="note">{note}</span></div>
      <button type="button" className="btn small" onClick={(e) => { e.stopPropagation(); onOpen(c); }}>{action}</button>
    </div>
  );
  const links = (c: Card) => <>
    {c.preview && <> · <a href={c.preview} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>プレビュー</a></>}
    {c.pr && <> · <a href={c.pr} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>PR</a></>}
  </>;

  return (
    <div className="todo">
      <div ref={rv} className={`todo-box review${focus === "review" ? " focus" : ""}`}>
        <h3>要確認 <span className="num">{review.length + stuck.length}</span><span className="note">あなたが見て決めるもの</span></h3>
        {review.map((c) => row(c, <>動作を確認して、OK なら完了、直すなら差し戻し{links(c)} · {ago(c.updatedAt)}から</>, "確認する"))}
        {stuck.map((c) => row(c, <>⚠ {parseCheck(c.check)?.message} · {stageName(c.stage)}{links(c)}</>, "開く"))}
        {!review.length && !stuck.length && <p className="note">いま確認するものはありません</p>}
      </div>
      <div ref={rn} className={`todo-box running${focus === "running" ? " focus" : ""}`}>
        <h3>実行中 <span className="num">{running.length}</span><span className="note">AI・Actions が進めているもの(待てば次へ進みます)</span></h3>
        {running.map((c) => row(c, <>{STAGES.find((s) => s.id === c.stage)?.name}{c.runner === "local" ? " · 手元の Claude で実装中" : c.stage === "building" ? " · Claude Code(Actions)で実装中" : ""}{links(c)} · {ago(c.updatedAt)}から</>, "開く"))}
        {!running.length && <p className="note">いま動いているものはありません</p>}
      </div>
    </div>
  );
}
