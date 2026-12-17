"use client";

/** Calendar for the E-bike and guided-tour booking forms (表v2 24・2026-12-17)：days off and full days are grey
 *  and can't be picked. Same look as the luggage-bus picker (lb-dp classes in globals.css). */
import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

type Lang = "en" | "ja";
const MON_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function DayPicker({ lang, value, min, max, closed, full, onChange }: { lang: Lang; value: string; min: string; max: string; closed: string[]; full: string[]; onChange: (iso: string) => void }) {
  const ja = lang === "ja";
  const start = value || min;
  const [ym, setYm] = useState({ y: Number(start.slice(0, 4)), m: Number(start.slice(5, 7)) });
  const key = (y: number, m: number) => `${y}-${String(m).padStart(2, "0")}`;
  const move = (d: number) => {
    let m = ym.m + d, y = ym.y;
    if (m < 1) { m = 12; y--; }
    if (m > 12) { m = 1; y++; }
    setYm({ y, m });
  };
  const first = new Date(Date.UTC(ym.y, ym.m - 1, 1));
  const days = new Date(Date.UTC(ym.y, ym.m, 0)).getUTCDate();
  const lead = (first.getUTCDay() + 6) % 7;
  const wd = ja ? ["月", "火", "水", "木", "金", "土", "日"] : ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
  const off = new Set(closed), fl = new Set(full);
  return (
    <div className="lb-dp">
      <div className="lb-dp-head">
        <button type="button" onClick={() => move(-1)} disabled={key(ym.y, ym.m) <= min.slice(0, 7)} aria-label={ja ? "前の月" : "Previous month"}><ChevronLeft size={16} /></button>
        <strong>{ja ? `${ym.y}年${ym.m}月` : `${MON_EN[ym.m - 1]} ${ym.y}`}</strong>
        <button type="button" onClick={() => move(1)} disabled={key(ym.y, ym.m) >= max.slice(0, 7)} aria-label={ja ? "次の月" : "Next month"}><ChevronRight size={16} /></button>
      </div>
      <div className="lb-dp-days">
        {wd.map((w) => <span key={w} className="lb-cal-wd">{w}</span>)}
        {Array.from({ length: lead }, (_, i) => <span key={`e${i}`} />)}
        {Array.from({ length: days }, (_, i) => {
          const iso = `${key(ym.y, ym.m)}-${String(i + 1).padStart(2, "0")}`;
          const out = iso < min || iso > max;
          const st = out || off.has(iso) ? "off" : fl.has(iso) ? "full" : "on";
          const label = out ? "" : st === "off" ? (ja ? "休み" : "Off") : st === "full" ? (ja ? "満車" : "Full") : "";
          return (
            <button type="button" key={iso} data-date={iso} data-status={st} className={`lb-dp-d ${st}${value === iso ? " sel" : ""}`} disabled={st !== "on"} aria-pressed={value === iso} aria-label={`${iso}${label ? ` ${label}` : ""}`} onClick={() => onChange(iso)}>
              <span>{i + 1}</span>
              {label && <small>{label}</small>}
            </button>
          );
        })}
      </div>
      <p className="lb-dp-legend">{ja ? "グレー＝休み・満車（選べません）" : "Grey = closed or full (can't be picked)"}{value && <> · <b>{value}</b></>}</p>
    </div>
  );
}

/** Loads the grey days for the picker. */
export function useDays(kind: "ebike" | "guide", lang: Lang) {
  const [d, setD] = useState<{ from: string; to: string; closed: string[]; full: string[] } | null>(null);
  useEffect(() => {
    fetch(`/api/ebike-days?lang=${lang}&k=${kind}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((j) => setD({ from: j.from, to: j.to, closed: j.closed ?? [], full: kind === "guide" ? [] : j.full ?? [] }))
      .catch(() => setD(null));
  }, [kind, lang]);
  return d;
}
