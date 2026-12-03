"use client";

import { useCallback, useEffect, useState } from "react";
import { api, ago } from "./common";
import type { Alert } from "@/lib/alerts";

export type AlertsApi = { alerts: Alert[] | null; dismiss: (ids: string[]) => void; dismissAll: () => void };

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
    return () => { clearInterval(t); window.removeEventListener("focus", load); };
  }, [enabled, load]);
  useEffect(() => { if (alerts) showBadge(alerts.length); }, [alerts]);
  const post = (body: unknown) => api("/api/alerts", "POST", body).catch(load);
  return {
    alerts,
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

/** スタート画面の通知カード。再連携・確認・進捗が、何のお知らせかと解消の操作つきで並ぶ。 */
export function AlertCards({ alerts: a }: { alerts: AlertsApi }) {
  const perm = useBadgePermission();
  if (!a.alerts?.length) return null;
  const hasDismissable = a.alerts.some((x) => !x.sticky);
  return (
    <section className="alerts" aria-label="お知らせ">
      <div className="alerts-h">
        <h2 className="life-sec">お知らせ <span className="num">{a.alerts.length}</span></h2>
        <div className="spacer" />
        {perm.ask && <button className="btn small" onClick={perm.allow}>アイコンにバッジを出す</button>}
        {hasDismissable && a.alerts.length > 1 && <button className="btn small" onClick={a.dismissAll}>すべて既読</button>}
      </div>
      {a.alerts.map((x) => (
        <div key={x.id} className={`alert ${x.level}${x.kind === "github" ? " bad" : ""}`}>
          <div className="alert-main">
            <b>{x.title}</b>
            <span className="note">{x.detail}{x.at && ` · ${ago(x.at)}`}</span>
          </div>
          <div className="btns">
            {x.href && <a className={`btn small${x.level === "action" ? " primary" : ""}`} href={x.href}>{x.label || "開く"}</a>}
            {!x.sticky && <button className="btn small" onClick={() => a.dismiss([x.id])}>既読</button>}
          </div>
        </div>
      ))}
    </section>
  );
}
