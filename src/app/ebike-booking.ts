/** E-bike rental: instant booking rules shared by the browser form and the server APIs.
 *  The server always recomputes price and availability; the browser copy is only for display. */
import { CLOSED_DAYS } from "./closed-days";

export type Lang = "en" | "ja";
export type Size = "large" | "small";

/** Bikes we own (2026-12: MOVE XS x4 for riders 150 cm+, VELMO PICO x2 for riders under 150 cm). */
export const FLEET: Record<Size, number> = { large: 4, small: 2 };
export const PRICE_PER_BIKE = 4000; // JPY per bike per day (campaign price)
export const HOURS = { en: "9:00–18:00", ja: "9:00〜18:00" };
export const CONSENT_FORM_URL = "https://forms.gle/sTXJwR6gzhcdiXTo9";
export const CANCEL_POLICY = {
  en: "Full refund if you cancel 3 or more days before your ride; 50% refund 1–2 days before; no refund on the day (rain included).",
  ja: "利用日の3日前までのキャンセルは全額返金、2日前〜前日は半額返金、当日は返金なし（雨天を含む）。",
};
export const SIZE_LABEL: Record<Size, { en: string; ja: string }> = {
  large: { en: "MOVE XS (riders 150 cm or taller)", ja: "MOVE XS（身長150cm以上）" },
  small: { en: "VELMO PICO (riders under 150 cm)", ja: "VELMO PICO（身長150cm未満）" },
};

/** Start / finish spots (same list as the old WhatsApp form). */
export const SPOTS: { id: string; en: string; ja: string }[] = [
  { id: "tsumago", en: "Tsumago", ja: "妻籠" },
  { id: "nagiso", en: "Nagiso Station (Izumiya Cafe)", ja: "南木曽駅前（イズミヤカフェ）" },
  { id: "kashiwaya", en: "Kashiwaya", ja: "柏屋" },
  { id: "junikane", en: "Junikane Station", ja: "十二兼駅前" },
  { id: "nojiri", en: "Nojiri Station", ja: "野尻駅前" },
  { id: "other", en: "Other spot in the area (reply to your confirmation email with the place)", ja: "エリア内のその他の場所（確認メールへの返信で場所をお知らせください）" },
];
export const spot = (id: string) => SPOTS.find((s) => s.id === id) ?? null;
/** Spot label in the guest's language; falls back to the stored English name. */
export const spotLabel = (id: string | undefined, fallback: string, lang: Lang) => (id && spot(id)?.[lang]) || fallback;

/** Japan-time today / tomorrow and whether it is already 23:00 or later. */
export function jstNow(now = Date.now()) {
  const jst = new Date(now + 9 * 3600 * 1000);
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  return {
    today: iso(jst),
    tomorrow: iso(new Date(jst.getTime() + 24 * 3600 * 1000)),
    afterDeadline: jst.getUTCHours() >= 23,
  };
}

/** Why a date can't be booked online, or null when it can.
 *  Rules: from tomorrow (by 23:00 JST the day before), not Mondays, not closed days, within 180 days. */
export function dateProblem(date: string, lang: Lang, now = Date.now()): string | null {
  const ja = lang === "ja";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return ja ? "日付を選んでください。" : "Please choose a date.";
  const t = jstNow(now);
  if (date <= t.today) return ja ? "当日のご予約はお受けしていません。翌日以降を選んでください。" : "Same-day bookings aren't available online. Please choose tomorrow or later.";
  if (date === t.tomorrow && t.afterDeadline)
    return ja ? "明日分の受付は前日23時で締め切りました。" : "Bookings for tomorrow closed at 23:00 (Japan time).";
  const d = new Date(`${date}T00:00:00Z`);
  if (d.getUTCDay() === 1) return ja ? "毎週月曜日はお休みです。" : "Rentals rest every Monday.";
  if (CLOSED_DAYS.has(date)) return ja ? "この日はお休みです。" : "We're closed on that day.";
  const limit = new Date(`${t.today}T00:00:00Z`).getTime() + 180 * 86400000;
  if (d.getTime() > limit) return ja ? "180日先までのご予約を承っています。" : "Bookings open up to 180 days ahead.";
  return null;
}

export type Quote =
  | { ok: true; large: number; small: number; bikes: number; total: number }
  | { ok: false; message: string };

/** Validate the request shape and compute the price (availability is checked separately). */
export function quote(
  input: { date: string; large: number; small: number; start: string; finish: string },
  lang: Lang,
  now = Date.now(),
): Quote {
  const ja = lang === "ja";
  const dp = dateProblem(input.date, lang, now);
  if (dp) return { ok: false, message: dp };
  const large = Math.floor(Number(input.large) || 0);
  const small = Math.floor(Number(input.small) || 0);
  if (large < 0 || small < 0 || large > FLEET.large || small > FLEET.small)
    return { ok: false, message: ja ? "台数を選び直してください。" : "Please choose the number of bikes again." };
  if (large + small < 1) return { ok: false, message: ja ? "1台以上選んでください。" : "Please choose at least one bike." };
  if (!spot(input.start) || !spot(input.finish))
    return { ok: false, message: ja ? "出発と到着の場所を選んでください。" : "Please choose where you start and finish." };
  const bikes = large + small;
  return { ok: true, large, small, bikes, total: bikes * PRICE_PER_BIKE };
}

export const yen = (n: number) => `¥${String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ",")}`;
