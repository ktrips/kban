/** リポジトリの色(色相 0〜359)。画面で選べる候補と、自動で選ぶときの規則。 */
export const HUES = [0, 20, 40, 75, 140, 165, 190, 215, 250, 275, 310, 340] as const;

const hash = (s: string) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7);

/** 保存された色があればそれ、なければリポジトリ名から決まる色(どこで見ても同じ)。 */
export const hueOf = (r: { full: string; hue?: number }) => (Number.isFinite(r.hue) ? (r.hue as number) : hash(r.full));

/** 追加するとき、いまのボードで使われていない色のうち、使われている色から一番離れたものを選ぶ。 */
export function autoHue(used: number[]): number {
  if (!used.length) return HUES[0];
  const dist = (a: number, b: number) => { const d = Math.abs(a - b) % 360; return Math.min(d, 360 - d); };
  let best: number = HUES[0], score = -1;
  for (const h of HUES) {
    const s = Math.min(...used.map((u) => dist(h, u)));
    if (s > score) { best = h; score = s; }
  }
  return best;
}

/** `ktrips/kban` → `kban`。ボードのアカウント(`ktrips`)のリポジトリは持ち主を省く。 */
export const shortFull = (full: string, account?: string) => {
  const [o, n] = full.split("/");
  return n && account && o.toLowerCase() === account.toLowerCase() ? n : full;
};
