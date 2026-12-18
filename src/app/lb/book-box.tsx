"use client";

import { useState } from "react";
import {
  LB_CHOICE_GROUPS,
  JR_STATIONS,
  jrOf,
  choicesForJr,
  findPoint,
  SEASON_START,
  SEASON_END,
} from "../luggage-bus";
import { jstNow } from "../lb-booking";

type Lang = "en" | "ja";


/** The stops of the booking box and the range checker: one list, grouped by town. */
export function LbStopOptions({ lang }: { lang: Lang }) {
  return (
    <>
      {LB_CHOICE_GROUPS.map((g) => (
        <optgroup key={g.area.key} label={g.area.name[lang]}>
          {g.points.map((p) => (
            <option key={p.en} value={p[lang]}>
              {p[lang]}
            </option>
          ))}
        </optgroup>
      ))}
    </>
  );
}

/** First and last day that can be picked: tomorrow (or the season start) to the season end. */
export const lbDateMin = () => {
  const t = jstNow().tomorrow;
  return t > SEASON_START ? t : SEASON_START;
};
export const LB_DATE_MAX = SEASON_END;

/** One end of a trip: first the nearest JR station, then the inn or place there
 *  (2026-11-24 社長: Googleマップとはつながず、最寄りのJR駅名からたどる). */
export function LbStopPicker({
  id,
  lang,
  value,
  onChange,
  extra,
}: {
  id: string;
  lang: Lang;
  value: string;
  onChange: (v: string) => void;
  /** Extra options after the JR stations (e.g. out-of-range towns). */
  extra?: { value: string; label: string }[];
}) {
  const ja = lang === "ja";
  const [jrPick, setJrPick] = useState<string>("");
  const jr = jrOf(value) ?? (extra?.some((x) => x.value === value) ? value : jrPick);
  const choices = jr ? choicesForJr(jr) : [];
  return (
    <div className="lb-stop-picker">
      <select
        id={`${id}-jr`}
        aria-label={ja ? "最寄りのJR駅" : "Nearest JR station"}
        value={jr}
        onChange={(e) => {
          const k = e.target.value;
          setJrPick(k);
          if (extra?.some((x) => x.value === k)) return onChange(k);
          const ch = choicesForJr(k);
          // A single choice (e.g. a station with only "another place") is picked straight away.
          onChange(ch.length === 1 ? ch[0][lang] : "");
        }}
      >
        <option value="">{ja ? "—最寄りのJR駅を選ぶ—" : "— nearest JR station —"}</option>
        <optgroup label={ja ? "JR中央本線(南→北)" : "JR Chuo Line (south → north)"}>
          {JR_STATIONS.map((j) => (
            <option key={j.key} value={j.key}>
              {ja ? `${j.name.ja}駅` : `${j.name.en} Station`}
            </option>
          ))}
        </optgroup>
        {extra && extra.length > 0 && (
          <optgroup label={ja ? "範囲外" : "Not on our route"}>
            {extra.map((x) => (
              <option key={x.value} value={x.value}>
                {x.label}
              </option>
            ))}
          </optgroup>
        )}
      </select>
      {choices.length > 0 && (
        <select id={id} aria-label={ja ? "宿・預け場所" : "Inn or drop point"} value={findPoint(value) ? value : ""} onChange={(e) => onChange(e.target.value)}>
          <option value="">{ja ? "—宿・預け場所を選ぶ—" : "— your inn or drop point —"}</option>
          {choices.map((p) => (
            <option key={p.en} value={p[lang]}>
              {p[lang]}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}
