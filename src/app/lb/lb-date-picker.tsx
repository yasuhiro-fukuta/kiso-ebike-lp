"use client";

/** Date picker for the booking box (2026-12-01 社長): days off show 「休み」,
 *  full days 「満室」, and neither can be picked. */
import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { dayStatus, roomFor, type LbAvailability } from "../lb-availability";

type Lang = "en" | "ja";
const MON_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function LbDatePicker({
  lang,
  av,
  value,
  min,
  max,
  nextDay,
  onChange,
}: {
  lang: Lang;
  av: LbAvailability;
  value: string;
  min: string;
  max: string;
  nextDay: boolean;
  onChange: (iso: string) => void;
}) {
  const ja = lang === "ja";
  const start = value || min;
  const [ym, setYm] = useState({ y: Number(start.slice(0, 4)), m: Number(start.slice(5, 7)) });
  const key = (y: number, m: number) => `${y}-${String(m).padStart(2, "0")}`;
  const canPrev = key(ym.y, ym.m) > min.slice(0, 7);
  const canNext = key(ym.y, ym.m) < max.slice(0, 7);
  const move = (d: number) => {
    let m = ym.m + d;
    let y = ym.y;
    if (m < 1) {
      m = 12;
      y--;
    }
    if (m > 12) {
      m = 1;
      y++;
    }
    setYm({ y, m });
  };
  const first = new Date(Date.UTC(ym.y, ym.m - 1, 1));
  const days = new Date(Date.UTC(ym.y, ym.m, 0)).getUTCDate();
  const lead = (first.getUTCDay() + 6) % 7;
  const wd = ja ? ["月", "火", "水", "木", "金", "土", "日"] : ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
  return (
    <div className="lb-dp" id="lbb-date">
      <div className="lb-dp-head">
        <button type="button" onClick={() => move(-1)} disabled={!canPrev} aria-label={ja ? "前の月" : "Previous month"}>
          <ChevronLeft size={16} />
        </button>
        <strong>{ja ? `${ym.y}年${ym.m}月` : `${MON_EN[ym.m - 1]} ${ym.y}`}</strong>
        <button type="button" onClick={() => move(1)} disabled={!canNext} aria-label={ja ? "次の月" : "Next month"}>
          <ChevronRight size={16} />
        </button>
      </div>
      <div className="lb-dp-days">
        {wd.map((w) => (
          <span key={w} className="lb-cal-wd">
            {w}
          </span>
        ))}
        {Array.from({ length: lead }, (_, i) => (
          <span key={`e${i}`} />
        ))}
        {Array.from({ length: days }, (_, i) => {
          const d = i + 1;
          const iso = `${key(ym.y, ym.m)}-${String(d).padStart(2, "0")}`;
          const st = iso < min || iso > max ? "closed" : dayStatus(av, iso);
          // A next-day delivery also needs room on the day after.
          const full = st === "open" && roomFor(av, iso, nextDay) <= 0;
          const off = st !== "open" || full;
          const label = st === "closed" ? (ja ? "休み" : "Off") : st === "full" || full ? (ja ? "満室" : "Full") : "";
          return (
            <button
              type="button"
              key={iso}
              data-date={iso}
              data-status={full ? "full" : st}
              className={`lb-dp-d ${off ? (st === "closed" ? "off" : "full") : "on"}${value === iso ? " sel" : ""}`}
              disabled={off}
              aria-pressed={value === iso}
              aria-label={`${iso}${label ? ` ${label}` : ""}`}
              onClick={() => onChange(iso)}
            >
              <span>{d}</span>
              {label && iso >= min && iso <= max && <small>{label}</small>}
            </button>
          );
        })}
      </div>
      <p className="lb-dp-legend">
        {ja ? "グレー＝休み・満室(選べません)" : "Grey = no runs or full (can't be picked)"}
        {value && <> · <b>{value}</b></>}
      </p>
    </div>
  );
}
