"use client";

import { HUES } from "@/lib/color";

/** リポジトリの色を選ぶ(決まった候補から)。 */
export function HuePicker({ value, onChange }: { value: number; onChange: (h: number) => void }) {
  return (
    <div className="huepick" role="radiogroup" aria-label="色">
      {HUES.map((h) => (
        <button key={h} type="button" role="radio" aria-checked={h === value} aria-label={`色 ${h}`} className={h === value ? "on" : ""}
          style={{ background: `hsl(${h} 70% 48%)` }} onClick={(e) => { e.stopPropagation(); onChange(h); }} />
      ))}
    </div>
  );
}
