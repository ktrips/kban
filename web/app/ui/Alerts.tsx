"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "./common";
import type { Alert, AlertKind } from "@/lib/alerts";

export type AlertsApi = { alerts: Alert[] | null; reload: () => void; dismiss: (ids: string[]) => void; dismissAll: () => void };

const TAG: Record<AlertKind, string> = { github: "再連携", "owner-github": "連携", review: "確認", check: "要確認", progress: "進捗" };
const PREVIEW = 5;

type BadgeNav = Navigator & { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
type NativeBridge = { webkit?: { messageHandlers?: { kbanBadge?: { postMessage: (n: number) => void } } } };

/** アプリのアイコンのバッジ(数)と、ブラウザのタブの題名に出す。 */
function showBadge(n: number) {
  // ホーム画面に追加した Web アプリ(PWA)。iOS では通知の許可が要る(許可がなければ何も起きない)
  try { (n ? (navigator as BadgeNav).setAppBadge?.(n) : (navigator as BadgeNav).clearAppBadge?.())?.catch(() => {}); } catch { /* 非対応 */ }
  // iPhone アプリ(WKWebView)。ネイティブ側がアイコンのバッジにする
  (window as unknown as NativeBridge).webkit?.messageHandlers?.kbanBadge?.postMessage(n);
  document.title = n ? `(${n}) kban` : "kban";
}

/** お知らせを 1 分ごと・画面に戻ったときに取り直し、バッジを更新する。どの画面でも動かす。 */
export function useAlerts(enabled: boolean): AlertsApi {
  const [alerts, setAlerts] = useState<Alert[] | null>(null);
  const load = useCallback(() => { api<{ alerts: Alert[] }>("/api/alerts").then((j) => setAlerts(j.alerts)).catch(() => {}); }, []);
  useEffect(() => {
    if (!enabled) return;
    load();
    const t = setInterval(load, 60_000);
    window.addEventListener("focus", load);
    window.addEventListener("hashchange", load); // 対処してホームに戻ったとき、数をすぐ取り直す
    return () => { clearInterval(t); window.removeEventListener("focus", load); window.removeEventListener("hashchange", load); };
  }, [enabled, load]);
  useEffect(() => { if (alerts) showBadge(alerts.length); }, [alerts]);
  const post = (body: unknown) => api("/api/alerts", "POST", body).catch(load);
  return {
    alerts,
    reload: load,
    dismiss: (ids) => { setAlerts((a) => a && a.filter((x) => !ids.includes(x.id))); post({ dismiss: ids }); },
    dismissAll: () => { setAlerts((a) => a && a.filter((x) => x.sticky)); post({ all: true }); },
  };
}

/** ホーム画面で、バッジを出すための通知の許可(ホーム画面に追加した Web アプリで、まだ聞いていないときだけ) */
function useBadgePermission() {
  const [ask, setAsk] = useState(false);
  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
    setAsk(standalone && typeof Notification !== "undefined" && Notification.permission === "default" && "setAppBadge" in navigator);
  }, []);
  return { ask, allow: () => Notification.requestPermission().then(() => setAsk(false)).catch(() => setAsk(false)) };
}

/** スタート画面のお知らせ。1行ずつ、最大5件。押すとそのカードの対処画面へ。対処すると数が減る。 */
export function AlertCards({ alerts: a }: { alerts: AlertsApi }) {
  const perm = useBadgePermission();
  const [more, setMore] = useState(false);
  if (!a.alerts?.length) return null;
  const shown = more ? a.alerts : a.alerts.slice(0, PREVIEW);
  const rest = a.alerts.length - PREVIEW;
  return (
    <section className="alerts" aria-label="お知らせ">
      <div className="alerts-h">
        <h2 className="life-sec">お知らせ <span className="num">{a.alerts.length}</span></h2>
        <div className="spacer" />
        {perm.ask && <button className="btn small" onClick={perm.allow}>アイコンにバッジを出す</button>}
      </div>
      {shown.map((x) => {
        const cls = `alert ${x.level}${x.kind === "github" ? " bad" : ""}`;
        const body = <><span className="alert-tag">{TAG[x.kind]}</span><span className="alert-title">{x.title}</span>{x.meta && <span className="alert-meta">{x.meta}</span>}</>;
        return x.href
          ? <a key={x.id} className={cls} href={x.href} title={x.detail}>{body}</a>
          : <div key={x.id} className={cls} title={x.detail}>{body}</div>;
      })}
      {rest > 0 && (
        <button type="button" className="alert-more" aria-expanded={more} onClick={() => setMore(!more)}>
          {more ? "閉じる" : `詳細を見る（ほか ${rest} 件）`}
        </button>
      )}
    </section>
  );
}
