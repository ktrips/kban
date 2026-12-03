/**
 * GitHub のユーザー認可トークンの期限。
 * GitHub App で「ユーザー認可トークンの期限」を有効にすると、アクセストークンは数時間で切れ、
 * refresh_token で更新する(refresh_token は更新のたびに新しいものに替わる)。
 * 期限のない OAuth App のトークンは expires_in も refresh_token も返さないので、ここでは何もしない。
 */
export const REFRESH_MARGIN_MS = 5 * 60_000;

/** トークン応答の expires_in(秒)から期限(ms)を作る。期限がなければ undefined */
export function expiresAtFrom(expiresIn: number | undefined, now = Date.now()) {
  return typeof expiresIn === "number" && expiresIn > 0 ? now + expiresIn * 1000 : undefined;
}

/** 期限の少し前(5分前)になったら更新する。期限がないトークンは更新しない */
export function needsRefresh(expiresAt: number | undefined, now = Date.now()) {
  return expiresAt !== undefined && now >= expiresAt - REFRESH_MARGIN_MS;
}
