"use client";

import { PriceTag } from "./price-tag";
import { useEffect, useState } from "react";
import { CheckCircle2, XCircle, MapPin, Clock, Wallet, ArrowRight, Search, Plus, Trash2, Mail, Copy, ShieldCheck } from "lucide-react";
import {
  OUT_OF_RANGE, HIKE_TIP,
  findPoint,
  estimate,
  isNextDay,
  nextIso,
  sameTown as isSameTown,
  areaAt,
  MAX_FARE_BAGS,
  dropPlaceText,
  holdNotes,
  yen,
  ARRIVE_BY,
  DROP_BY,
  CANCEL_SHORT,
} from "../luggage-bus";
import { searchStops, type SearchEntry } from "../lb-names";
import { LB_TRIP_PRESETS, presetPoint, type TripPreset } from "../lb-presets";
import { LbStopPicker, lbDateMin, LB_DATE_MAX } from "./book-box";
import { useLb } from "./lb-chrome";
import { useLbAvailability } from "./use-availability";
import { LbDatePicker } from "./lb-date-picker";
import { quoteLb, needsInnBooking } from "../lb-booking";
import { LB_COMPENSATION_YEN, LB_COMPENSATION_PERSON_YEN } from "../lb-config";
import { gmailComposeUrl, mailtoUrl, openMail, reserveTab } from "../../lib/mail-open";
import { encodeReq, newReqId, requestMail, LB_MAIL, LB_MAX_DAYS, EMAIL_RE, type LbReq } from "../../lib/lb-request";
import { firstShortDay, maxBagsForTrip } from "../../lib/lb-legs";

type Lang = "en" | "ja";
const OUT = "out:";

/** One end of a trip: pick the nearest JR station, then the inn or drop point there.
 *  Typing an inn or station name is a shortcut (no Google Maps — 2026-11-24 社長). */
function EndPicker({
  id,
  lang,
  label,
  value,
  onChange,
}: {
  id: string;
  lang: Lang;
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  const ja = lang === "ja";
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const hits: SearchEntry[] = open ? searchStops(q) : [];

  const pick = (e: SearchEntry) => {
    onChange(e.point ? e.point[lang] : `${OUT}${e.out}`);
    setQ(e.label[lang]);
    setOpen(false);
  };

  const fp = findPoint(value);
  const area = fp ? areaAt(fp.pos) : null;

  return (
    <div className="lb-end">
      <span className="lb-end-label">{label}</span>
      <LbStopPicker
        id={id}
        lang={lang}
        value={value}
        onChange={onChange}
        extra={OUT_OF_RANGE.map((o) => ({ value: `${OUT}${o.key}`, label: o.name[lang] }))}
      />
      <div className="lb-finder">
        <Search size={16} aria-hidden />
        <input
          id={`${id}-name`}
          type="text"
          inputMode="search"
          autoComplete="off"
          role="combobox"
          aria-expanded={hits.length > 0}
          aria-controls={`${id}-list`}
          placeholder={ja ? "または宿・駅の名前で探す" : "or search by inn or station name"}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            if (hits[0]) pick(hits[0]);
          }}
        />
      </div>
      {hits.length > 0 && (
        <ul className="lb-suggest" id={`${id}-list`} role="listbox">
          {hits.map((h) => (
            <li key={`${h.label.en}|${h.point?.en ?? h.out}`} role="option" aria-selected={false}>
              <button type="button" onClick={() => pick(h)}>
                <b>{h.label[lang]}</b>
                <small>
                  {h.point
                    ? ja
                      ? `${areaAt(h.point.pos)?.name.ja ?? ""}として見積もり`
                      : `priced as ${areaAt(h.point.pos)?.name.en ?? ""}`
                    : ja
                      ? "範囲外"
                      : "not on our route"}
                </small>
              </button>
            </li>
          ))}
        </ul>
      )}
      {open && q.trim().length >= 2 && hits.length === 0 && (
        <p className="book-hint">
          {ja
            ? "見つかりません。宿の最寄りのJR駅を上で選び、「その他の宿」を選んでください。"
            : "No match. Choose your inn's nearest JR station above, then \"another inn\"."}
        </p>
      )}
      {area && (
        <p className="lb-judge" role="status">
          <CheckCircle2 size={15} />{" "}
          {ja ? (
            <>
              <b>{area.name.ja}</b>として見積もります。
            </>
          ) : (
            <>
              Priced as <b>{area.name.en}</b>.
            </>
          )}
        </p>
      )}
    </div>
  );
}

type Leg = { from: string; to: string; fromBooking: string; toBooking: string; fromPlace: string; toPlace: string };
const emptyLeg = (from = "", to = ""): Leg => ({ from, to, fromBooking: "", toBooking: "", fromPlace: "", toPlace: "" });

/** Result of one day: range, where to leave the bags, when they arrive, the price. */
function LegResult({ lang, leg, bags }: { lang: Lang; leg: Leg; bags: number }) {
  const ja = lang === "ja";
  const { base } = useLb();
  const fp = findPoint(leg.from);
  const tp = findPoint(leg.to);
  const outside = [leg.from, leg.to]
    .filter((x) => x.startsWith(OUT))
    .map((x) => OUT_OF_RANGE.find((o) => `${OUT}${o.key}` === x))
    .filter((o): o is (typeof OUT_OF_RANGE)[number] => !!o);
  const both = !!fp && !!tp;
  const sameTown = both && isSameTown(fp!.pos, tp!.pos);
  const est = both ? estimate(fp!.pos, tp!.pos, bags) : null;
  const nextDay = both && isNextDay(fp!.pos, tp!.pos);
  const otherHref = `${base}${ja ? "/ja" : ""}/other-services`;

  if (outside.length > 0)
    return (
      <div className="lb-check-result out" role="status">
        <p>
          <XCircle size={18} />{" "}
          <strong>
            {ja
              ? `${outside.map((o) => o.name.ja).join("・")}は範囲外です。`
              : `${outside.map((o) => o.name.en).join(" and ")} ${outside.length > 1 ? "are" : "is"} not on our route.`}
          </strong>
        </p>
        <p>{HIKE_TIP.hike[ja ? "ja" : "en"]}</p>
        <p>
          {HIKE_TIP.inn[ja ? "ja" : "en"]}{" "}
          <a href={otherHref}>
            {ja ? "馬籠・妻籠に対応している業者を見る" : "See local services that cover Magome and Tsumago"} <ArrowRight size={14} />
          </a>
        </p>
      </div>
    );
  if (!both) return null;
  return (
    <div className="lb-check-result" role="status">
      {sameTown ? (
        <p>
          <XCircle size={18} />{" "}
          <strong>{ja ? "同じ町の中の区間です。この区間は承っていません。" : "Both ends are in the same town. We don't serve this trip."}</strong>
        </p>
      ) : (
        <>
          <p>
            <CheckCircle2 size={18} /> <strong>{ja ? "範囲内です。" : "Yes, we cover this trip."}</strong>
          </p>
          <p>
            <MapPin size={16} /> <b>{ja ? "荷物を置く場所:" : "Where to leave your bags: "}</b>
            {dropPlaceText(fp!, lang)}
          </p>
          {holdNotes(fp, tp, lang).map((t) => (
            <p key={t} className="lb-nextday">
              ※{t}
            </p>
          ))}
          <p>
            <Clock size={16} /> <b>{ja ? "届く時刻:" : "When they arrive: "}</b>
            {nextDay
              ? ja ? `翌日の${ARRIVE_BY}までに届きます。` : `By ${ARRIVE_BY} the next day.`
              : ja
                ? `朝${DROP_BY}までに置いていただければ、その日の${ARRIVE_BY}までに届きます。`
                : `Leave them by ${DROP_BY} in the morning, and they arrive by ${ARRIVE_BY} the same day.`}
          </p>
          <p>
            <Wallet size={16} /> <b>{ja ? "料金:" : "Price: "}</b>
            {est ? <><PriceTag total={est.total} list={est.list} lang={lang} /> ({est.parts.map((p) => p[lang]).join(" + ")})</> : "—"}
          </p>
        </>
      )}
    </div>
  );
}

const addDays = (iso: string, n: number) => {
  let d = iso;
  for (let i = 0; i < n; i++) d = nextIso(d);
  return d;
};

/** The booking page: one form (2026-12-13 社長「重複するところは重複しないように、重複していないところは存続させて」).
 *  よくある行程・何日分でも・宿名で探す・範囲の判定 はそのまま。日付と個数は1か所だけ（日付は空きカレンダー）。
 *  送るのは何日分でも1通の予約依頼メール（Gmail・本文入り）。 */
export function LbPlanner({ lang }: { lang: Lang }) {
  const ja = lang === "ja";
  const { av } = useLbAvailability();
  const [legs, setLegs] = useState<Leg[]>([emptyLeg()]);
  const [date, setDate] = useState("");
  const [bags, setBags] = useState("1");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [presetId, setPresetId] = useState<string | null>(null);
  // Re-mount the pickers when a preset is applied, so their typed text resets.
  const [gen, setGen] = useState(0);
  const [tried, setTried] = useState(false);
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [sent, setSent] = useState<{ subject: string; body: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const applyPreset = (p: TripPreset) => {
    const sorted = [...p.legs].sort((a, b) => a.day - b.day);
    setLegs(sorted.map((l) => emptyLeg(presetPoint(l.from)[lang], presetPoint(l.to)[lang])));
    setPresetId(p.id);
    setGen((g) => g + 1);
  };
  const setLeg = (i: number, k: "from" | "to") => (v: string) =>
    setLegs((cur) => cur.map((l, j) => (j === i ? { ...l, [k]: v } : j === i + 1 && k === "to" && !l.from ? { ...l, from: v } : l)));
  const setLegText = (i: number, k: "fromBooking" | "toBooking" | "fromPlace" | "toPlace") => (e: React.ChangeEvent<HTMLInputElement>) =>
    setLegs((cur) => cur.map((l, j) => (j === i ? { ...l, [k]: e.target.value } : l)));
  const addLeg = () => setLegs((cur) => (cur.length >= LB_MAX_DAYS ? cur : [...cur, emptyLeg(cur[cur.length - 1]?.to ?? "", "")]));
  const removeLeg = (i: number) => setLegs((cur) => (cur.length > 1 ? cur.filter((_, j) => j !== i) : cur));

  useEffect(() => setErr(null), [legs, date, bags]);

  const nBags = Number(bags);
  const closed = new Set(av.closed);
  const rows = legs.map((leg, i) => {
    const fp = findPoint(leg.from);
    const tp = findPoint(leg.to);
    const legDate = date ? addDays(date, i) : "";
    const nextDay = !!fp && !!tp && isNextDay(fp.pos, tp.pos);
    const est = fp && tp ? estimate(fp.pos, tp.pos, nBags) : null;
    const q = quoteLb(
      { name: name || "-", date: legDate, from: leg.from, to: leg.to, bags: nBags, fromBooking: leg.fromBooking, toBooking: leg.toBooking, fromPlace: leg.fromPlace, toPlace: leg.toPlace },
      lang,
      undefined,
      closed,
    );
    return { fp, tp, legDate, nextDay, est, q };
  });
  const days = rows.map((r) => ({ date: r.legDate, nextDay: r.nextDay }));
  // Most bags every day of the trip can still take (no date yet: all 20).
  const maxBags = date ? maxBagsForTrip(av, days, MAX_FARE_BAGS) : MAX_FARE_BAGS;
  useEffect(() => {
    if (date && maxBags > 0 && nBags > maxBags) setBags(String(maxBags));
  }, [date, maxBags, nBags]);
  const short = date ? firstShortDay(av, days, nBags) : -1;

  const multi = legs.length > 1;
  const dayLabel = (i: number) => (multi ? (ja ? `${i + 1}日目：` : `Day ${i + 1}: `) : "");
  const missing: string[] = [];
  if (!date) missing.push(ja ? "日付を選んでください" : "Choose a date");
  rows.forEach((r, i) => {
    const leg = legs[i];
    if (leg.from.startsWith(OUT) || leg.to.startsWith(OUT)) missing.push(dayLabel(i) + (ja ? "範囲外の場所が入っています" : "a place is not on our route"));
    else if (!r.fp) missing.push(dayLabel(i) + (ja ? "預ける場所を選んでください" : "choose where you leave your bags"));
    else if (!r.tp) missing.push(dayLabel(i) + (ja ? "受け取る場所を選んでください" : "choose where you collect them"));
    else if (date && r.q.kind === "error") missing.push(dayLabel(i) + r.q.message);
    else if (date && r.q.kind === "approval") missing.push(dayLabel(i) + (ja ? "この区間・日はサイトから受け付けできません" : "we can't take this day online"));
  });
  if (date && short >= 0) missing.push(dayLabel(short) + (ja ? "この日は満室か、残りが足りません。別の日をお選びください" : "that day is full or short of room"));
  if (!name.trim()) missing.push(ja ? "お名前を入れてください" : "Enter your name");
  if (!EMAIL_RE.test(email.trim())) missing.push(ja ? "メールアドレスを入れてください" : "Enter your email address");
  const ready = missing.length === 0 && rows.every((r) => r.q.kind === "instant");
  const total = rows.reduce((x, r) => x + (r.est?.total ?? 0), 0);
  const list = rows.reduce((x, r) => x + (r.est?.list ?? 0), 0);
  const allPriced = rows.every((r) => !!r.est);

  const request = async () => {
    if (sending) return;
    if (!ready) {
      setTried(true);
      return;
    }
    setSending(true);
    const tab = reserveTab();
    const r: LbReq = {
      id: newReqId(),
      lang,
      name: name.trim(),
      email: email.trim(),
      bags: nBags,
      legs: legs.map((l, i) => ({
        date: rows[i].legDate,
        from: l.from,
        to: l.to,
        fromBooking: l.fromBooking.trim() || undefined,
        toBooking: l.toBooking.trim() || undefined,
        fromPlace: l.fromPlace.trim() || undefined,
        toPlace: l.toPlace.trim() || undefined,
      })),
    };
    // Tell our inbox first (it carries the ready-made acceptance reply), then open the guest's mail app.
    try {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 5000);
      const res = await fetch("/api/lb-request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ r: encodeReq(r) }),
        signal: ctl.signal,
      });
      clearTimeout(timer);
      if (res.status === 409) {
        const j = await res.json().catch(() => ({}));
        setErr(j.error ?? (ja ? "この日は受け付けできません。別の日を選んでください。" : "We can't take this booking. Please choose another date."));
        tab?.close();
        setSending(false);
        return;
      }
    } catch {
      /* our copy failed: the guest's own mail still reaches us */
    }
    const mail = requestMail(r, rows.map((x) => ({ total: x.est?.total ?? 0, list: x.est?.list ?? 0, nextDay: x.nextDay })));
    setSent(mail);
    setSending(false);
    openMail({ to: LB_MAIL, ...mail }, tab);
  };
  const copy = async () => {
    if (!sent) return;
    try {
      await navigator.clipboard.writeText(`${LB_MAIL}\n${sent.subject}\n\n${sent.body}`);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <section className="lb-bookbox lb-checker" id="book-box" aria-label={ja ? "予約" : "Booking"}>
      <h2>{ja ? "日付と駅を選ぶと、金額がすぐ出ます。" : "Pick a date and your stops. See the price at once."}</h2>

      <div className="lb-presets" role="group" aria-label={ja ? "よくある行程" : "Common trips"}>
        <p className="lb-presets-title">{ja ? "よくある行程から選んで、直すだけ:" : "Start from a common trip, then adjust:"}</p>
        <div className="lb-presets-row">
          {LB_TRIP_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`lb-preset${presetId === p.id ? " on" : ""}`}
              aria-pressed={presetId === p.id}
              onClick={() => applyPreset(p)}
            >
              <b>{p.title[lang]}</b>
              <small>{p.note[lang]}</small>
            </button>
          ))}
        </div>
      </div>

      <div className="lb-bookbox-grid">
        <div className={`lbb-field wide${tried && !date ? " lb-missing" : ""}`}>
          <span>{ja ? (multi ? "1日目の日付(荷物を置く日)" : "日付(荷物を置く日)") : multi ? "Date of day 1 (the day you leave your bags)" : "Date (the day you leave your bags)"}</span>
          <LbDatePicker lang={lang} av={av} value={date} min={lbDateMin()} max={LB_DATE_MAX} nextDay={rows[0]?.nextDay ?? false} onChange={setDate} />
          {multi && date && (
            <small className="book-hint">{ja ? "2日目以降は、続く日付になります。" : "Day 2 onwards follow on the next days."}</small>
          )}
        </div>
        <label>
          <span>{ja ? "個数" : "Bags"}</span>
          <select id="lbb-bags" value={bags} onChange={(e) => setBags(e.target.value)}>
            {Array.from({ length: MAX_FARE_BAGS }, (_, i) => String(i + 1)).map((n) => (
              <option key={n} value={n} disabled={Number(n) > maxBags}>
                {n}
              </option>
            ))}
          </select>
          {date && maxBags < MAX_FARE_BAGS && maxBags > 0 && (
            <small className="book-hint">{ja ? `この日程は残り${maxBags}個まで` : `Up to ${maxBags} bags on these days`}</small>
          )}
        </label>
      </div>

      {legs.map((leg, i) => {
        const r = rows[i];
        const fromInnAsk = !!r.fp && !r.fp.place && r.fp.pos !== null;
        const toInnAsk = !!r.tp && !r.tp.place && r.tp.pos !== null;
        return (
          <div className="lb-leg" key={`${gen}-${i}`}>
            {multi && (
              <div className="lb-leg-head">
                <b>
                  {ja ? `${i + 1}日目` : `Day ${i + 1}`}
                  {r.legDate ? ` · ${r.legDate}` : ""}
                </b>
                <button type="button" className="lb-leg-remove" onClick={() => removeLeg(i)} aria-label={ja ? "この日を消す" : "Remove this day"}>
                  <Trash2 size={14} /> {ja ? "消す" : "Remove"}
                </button>
              </div>
            )}
            <div className="lb-leg-ends">
              <EndPicker
                id={`lbc-from-${i}`}
                lang={lang}
                label={ja ? "出発(今夜の宿 または 乗る駅)" : "From (tonight's inn, or the station you leave from)"}
                value={leg.from}
                onChange={setLeg(i, "from")}
              />
              <EndPicker
                id={`lbc-to-${i}`}
                lang={lang}
                label={ja ? "到着(次の宿 または 降りる駅)" : "To (your next inn, or the station you arrive at)"}
                value={leg.to}
                onChange={setLeg(i, "to")}
              />
            </div>
            {(fromInnAsk || toInnAsk || needsInnBooking(leg.from) || needsInnBooking(leg.to)) && (
              <div className="lb-bookbox-grid">
                {fromInnAsk && (
                  <label>
                    <span>{ja ? "出発の宿・場所の名前" : "Name of the inn or place you leave from"}</span>
                    <input type="text" value={leg.fromPlace} onChange={setLegText(i, "fromPlace")} />
                  </label>
                )}
                {needsInnBooking(leg.from) && (
                  <label>
                    <span>{ja ? "出発の宿の予約名" : "Name on the departure inn booking"}</span>
                    <input type="text" value={leg.fromBooking} onChange={setLegText(i, "fromBooking")} />
                  </label>
                )}
                {toInnAsk && (
                  <label>
                    <span>{ja ? "届け先の宿・場所の名前" : "Name of the inn or place your bags go to"}</span>
                    <input type="text" value={leg.toPlace} onChange={setLegText(i, "toPlace")} />
                  </label>
                )}
                {needsInnBooking(leg.to) && (
                  <label>
                    <span>{ja ? "届け先の宿の予約名" : "Name on the destination inn booking"}</span>
                    <input type="text" value={leg.toBooking} onChange={setLegText(i, "toBooking")} />
                  </label>
                )}
              </div>
            )}
            <LegResult lang={lang} leg={leg} bags={nBags} />
          </div>
        );
      })}

      <div className="lb-leg-add">
        {legs.length < LB_MAX_DAYS && (
          <button type="button" className="lb-preset" onClick={addLeg}>
            <Plus size={14} /> {ja ? "次の日の区間を足す" : "Add the next day"}
          </button>
        )}
      </div>

      <div className="lb-bookbox-grid">
        <label className={`wide${tried && !name.trim() ? " lb-missing" : ""}`}>
          <span>{ja ? "氏名" : "Your name"}</span>
          <input id="lbb-name" type="text" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
        </label>
        <label className={`wide${tried && !EMAIL_RE.test(email.trim()) ? " lb-missing" : ""}`}>
          <span>{ja ? "メールアドレス（お支払いのリンクをここへ送ります）" : "Email (we send the payment link here)"}</span>
          <input id="lbb-email" type="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" placeholder="you@example.com" />
        </label>
      </div>
      {legs.some((l) => needsInnBooking(l.from) || needsInnBooking(l.to)) && (
        <p className="book-hint">
          {ja ? "宿の予約名は、こちらから宿へ事前に連絡するために使います。" : "We use the inn booking names to let both inns know ahead of time."}
        </p>
      )}

      <div className="lb-bookbox-price">
        {allPriced ? <PriceTag total={total} list={list} lang={lang} /> : <strong>—</strong>}
        <span>
          {allPriced
            ? multi ? (ja ? `${legs.length}日分の合計・荷物${nBags}個` : `Total for ${legs.length} days, ${nBags} bags`) : ja ? `荷物${nBags}個` : `${nBags} bag${nBags > 1 ? "s" : ""}`
            : ja ? "最寄りのJR駅・宿と個数を選ぶと出ます" : "Choose your stations, inns and bags to see the price"}
        </span>
      </div>

      {err && <p className="lb-msg" role="alert">{err}</p>}
      {tried && missing.length > 0 && (
        <div className="lb-msg" role="alert">
          {ja ? "あと少しです：" : "Almost there:"}
          <ul>{missing.map((m) => <li key={m}>{m}</li>)}</ul>
        </div>
      )}

      <div className="lb-bookbox-actions">
        <button type="button" className="stay-cta book-pay" onClick={request} aria-disabled={!ready || sending}>
          <Mail size={16} /> {sending ? (ja ? "メールを開いています…" : "Opening your mail…") : ja ? "Gmailで予約を依頼する" : "Send a booking request by email"}
        </button>
      </div>
      <p className="book-hint">
        {ja
          ? "Gmailが新しいタブで開き、本文は入った状態になります（スマホはメールアプリ）。そのまま送信してください。空きを確かめて、お支払いのリンクをメールでお送りします（原則6時間以内）。お支払いで予約が確定します。"
          : "Gmail opens in a new tab with everything filled in (the mail app on phones). Just send it. We check the days and email you a payment link (usually within 6 hours). Your booking is confirmed when you pay."}
      </p>
      {sent && (
        <p className="book-hint">
          {ja ? "本文入りのメールを開きました。そちらで送信を押してください。開かなかったときは：" : "A new mail with everything filled in has opened. Please press Send there. If it did not open:"}{" "}
          <a className="lb-linkbtn" href={gmailComposeUrl({ to: LB_MAIL, ...sent })} target="_blank" rel="noopener">{ja ? "Gmailで開く" : "Open in Gmail"}</a>{" · "}
          <a className="lb-linkbtn" href={mailtoUrl({ to: LB_MAIL, ...sent })}>{ja ? "ほかのメールアプリで開く" : "Other mail app"}</a>{" · "}
          <button type="button" className="lb-linkbtn" onClick={copy}>
            <Copy size={13} /> {copied ? (ja ? "コピーしました" : "Copied") : ja ? "宛先と本文をコピー" : "Copy address and text"}
          </button>
        </p>
      )}
      <p className="lb-bookbox-trust">
        <ShieldCheck size={14} />{" "}
        {ja
          ? `前日23時まで受付 ・ ${CANCEL_SHORT.ja} ・ 補償 1個${yen(LB_COMPENSATION_YEN)}/1人${yen(LB_COMPENSATION_PERSON_YEN)}まで`
          : `Book by 23:00 the day before · ${CANCEL_SHORT.en} · Covered up to ${yen(LB_COMPENSATION_YEN)} per bag / ${yen(LB_COMPENSATION_PERSON_YEN)} per person`}
      </p>
    </section>
  );
}
