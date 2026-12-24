/** Luggage Bus booking requests (2026-12-13 社長の機能一覧):
 *  予約＝サイトで空きを見て、Gmailで予約依頼（本文は自動で入る）→
 *  受ける場合だけ、こちらから支払いリンクをメールで返す → 支払いページで正式予約・決済。
 *  キャンセル＝サイトのキャンセル依頼ページから、Gmailでキャンセル依頼（本文は自動で入る）。
 *  This file runs in the browser and on the server (no Node APIs). */

export type Lang = "en" | "ja";
export const LB_MAIL = "llcfromscratch@gmail.com";

/** One day of the trip. */
export type LbLeg = {
  date: string;
  from: string;
  to: string;
  fromBooking?: string;
  toBooking?: string;
  fromPlace?: string;
  toPlace?: string;
};

/** Everything we need to rebuild the booking later (the pay link carries this).
 *  2026-12-13 社長「二日目を予約することができなくなりましたが？」：1件の依頼に何日分でも入る。 */
export type LbReq = { id: string; lang: Lang; name: string; bags: number; legs: LbLeg[]; email?: string; payBy?: string };
import { EMAIL_RE } from "./pay-by";
export { EMAIL_RE, payDeadline, payExpired, payByText } from "./pay-by";
export const LB_MAX_DAYS = 7;

const b64urlEncode = (s: string) => {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const b64urlDecode = (s: string) => {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
};

export function encodeReq(r: LbReq): string {
  const g = r.legs.map((l) => {
    const o: Record<string, string> = { d: l.date, f: l.from, t: l.to };
    if (l.fromBooking) o.fb = l.fromBooking;
    if (l.toBooking) o.tb = l.toBooking;
    if (l.fromPlace) o.fp = l.fromPlace;
    if (l.toPlace) o.tp = l.toPlace;
    return o;
  });
  const o: Record<string, unknown> = { i: r.id, l: r.lang, n: r.name, b: r.bags, g };
  if (r.email) o.e = r.email;
  if (r.payBy) o.v = r.payBy;
  return b64urlEncode(JSON.stringify(o));
}

export function decodeReq(code: string | undefined | null): LbReq | null {
  if (!code || code.length > 6000 || !/^[A-Za-z0-9_-]+$/.test(code)) return null;
  try {
    const o = JSON.parse(b64urlDecode(code));
    const s = (v: unknown, max = 80) => (typeof v === "string" ? v.slice(0, max) : "");
    if (!Array.isArray(o.g) || o.g.length < 1 || o.g.length > LB_MAX_DAYS) return null;
    const legs: LbLeg[] = o.g.map((x: Record<string, unknown>) => ({
      date: s(x.d, 10),
      from: s(x.f),
      to: s(x.t),
      fromBooking: s(x.fb) || undefined,
      toBooking: s(x.tb) || undefined,
      fromPlace: s(x.fp) || undefined,
      toPlace: s(x.tp) || undefined,
    }));
    const r: LbReq = { id: s(o.i, 20), lang: o.l === "ja" ? "ja" : "en", name: s(o.n), bags: Number(o.b), legs, email: s(o.e, 120) || undefined, payBy: s(o.v, 30) || undefined };
    if (r.email && !EMAIL_RE.test(r.email)) return null;
    if (r.payBy && Number.isNaN(Date.parse(r.payBy))) return null;
    if (!/^LB-\d{4}-[A-Z0-9]{4}$/.test(r.id) || !r.name) return null;
    if (!Number.isInteger(r.bags) || r.bags < 1 || r.bags > 20) return null;
    if (legs.some((l) => !/^\d{4}-\d{2}-\d{2}$/.test(l.date) || !l.from || !l.to)) return null;
    return r;
  } catch {
    return null;
  }
}

/** Request number shown to the guest and used to match the mails, e.g. LB-1213-K7QX. */
export function newReqId(now = new Date()): string {
  const jst = new Date(now.getTime() + 9 * 3600_000);
  const mmdd = `${String(jst.getUTCMonth() + 1).padStart(2, "0")}${String(jst.getUTCDate()).padStart(2, "0")}`;
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let tail = "";
  const rnd = new Uint8Array(4);
  crypto.getRandomValues(rnd);
  rnd.forEach((x) => (tail += abc[x % abc.length]));
  return `LB-${mmdd}-${tail}`;
}

export const yenText = (n: number) => `¥${String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ",")}`;

const stop = (label: string, place?: string) => (place ? `${label}（${place}）` : label);

export type LegPrice = { total: number; list: number; nextDay: boolean };

/** The booking-request mail the guest sends from their own mail app (all filled in). */
export function requestMail(r: LbReq, prices: LegPrice[]) {
  const ja = r.lang === "ja";
  const multi = r.legs.length > 1;
  const total = prices.reduce((x, p) => x + p.total, 0);
  const list = prices.reduce((x, p) => x + p.list, 0);
  const first = r.legs[0];
  const last = r.legs[r.legs.length - 1];
  const subject = ja
    ? `【予約依頼】ラゲッジバス ${first.date}${multi ? `〜${last.date}（${r.legs.length}日分）` : ` ${first.from} → ${first.to}`} 荷物${r.bags}個（${r.id}）`
    : `Booking request: Luggage Bus ${first.date}${multi ? ` to ${last.date} (${r.legs.length} days)` : ` ${first.from} → ${first.to}`}, ${r.bags} bag${r.bags > 1 ? "s" : ""} (${r.id})`;
  const legLines = r.legs.flatMap((l, i) => {
    const p = prices[i];
    const head = multi ? (ja ? `■ ${i + 1}日目 ${l.date}` : `■ Day ${i + 1}: ${l.date}`) : ja ? `日付（荷物を置く日）：${l.date}` : `Date (the day I leave my bags): ${l.date}`;
    return ja
      ? [
          head,
          `預ける場所：${stop(l.from, l.fromPlace)}`,
          ...(l.fromBooking ? [`出発の宿の予約名：${l.fromBooking}`] : []),
          `受け取る場所：${stop(l.to, l.toPlace)}`,
          ...(l.toBooking ? [`届け先の宿の予約名：${l.toBooking}`] : []),
          ...(p ? [`料金の目安：${yenText(p.total)}${p.list > p.total ? `（定価 ${yenText(p.list)}）` : ""}${p.nextDay ? "・翌日のお届け" : ""}`] : []),
          "",
        ]
      : [
          head,
          `Drop off at: ${stop(l.from, l.fromPlace)}`,
          ...(l.fromBooking ? [`Name on the departure inn booking: ${l.fromBooking}`] : []),
          `Collect at: ${stop(l.to, l.toPlace)}`,
          ...(l.toBooking ? [`Name on the destination inn booking: ${l.toBooking}`] : []),
          ...(p ? [`Estimated price: ${yenText(p.total)}${p.list > p.total ? ` (regular ${yenText(p.list)})` : ""}${p.nextDay ? ", delivered the next day" : ""}`] : []),
          "",
        ];
  });
  const lines = ja
    ? [
        "ラゲッジバス中山道 御中",
        "",
        "下の内容で荷物運びをお願いします。",
        "",
        `受付番号：${r.id}`,
        `氏名：${r.name}`,
        ...(r.email ? [`メール：${r.email}`] : []),
        `個数：${r.bags}個`,
        "",
        ...legLines,
        ...(multi ? [`合計の目安：${yenText(total)}${list > total ? `（定価 ${yenText(list)}）` : ""}`, ""] : []),
        "（このまま送信してください。空きを確かめて、お支払いのリンクをメールでお送りします。お支払いで予約が確定します。）",
      ]
    : [
        "Hello Luggage Bus Nakasendo,",
        "",
        "I'd like to book luggage transfer as below.",
        "",
        `Request no.: ${r.id}`,
        `Name: ${r.name}`,
        ...(r.email ? [`Email: ${r.email}`] : []),
        `Bags: ${r.bags}`,
        "",
        ...legLines,
        ...(multi ? [`Estimated total: ${yenText(total)}${list > total ? ` (regular ${yenText(list)})` : ""}`, ""] : []),
        "(Just send this mail. We check the days and email you a payment link. Your booking is confirmed when you pay.)",
      ];
  return { subject, body: lines.join("\n") };
}

/** The cancellation-request mail (also filled in for the guest). */
export function cancelMail(
  lang: Lang,
  v: { id?: string; date: string; name: string; route: string; bags: string; reason: string },
  refund: string,
) {
  const ja = lang === "ja";
  const subject = ja
    ? `【キャンセル依頼】ラゲッジバス ${v.date} ${v.name}${v.id ? `（${v.id}）` : ""}`
    : `Cancellation request: Luggage Bus ${v.date}, ${v.name}${v.id ? ` (${v.id})` : ""}`;
  const lines = ja
    ? [
        "ラゲッジバス中山道 御中",
        "",
        "下の予約のキャンセルをお願いします。",
        "",
        ...(v.id ? [`受付番号：${v.id}`] : []),
        `日付（荷物を置く日）：${v.date}`,
        `氏名（予約の名前）：${v.name}`,
        ...(v.route ? [`区間：${v.route}`] : []),
        ...(v.bags ? [`個数：${v.bags}個`] : []),
        ...(v.reason ? [`理由：${v.reason}`] : []),
        `返金の目安：${refund}`,
        "",
        "（このまま送信してください。キャンセルの完了と返金額をメールでお知らせします。）",
      ]
    : [
        "Hello Luggage Bus Nakasendo,",
        "",
        "Please cancel my booking below.",
        "",
        ...(v.id ? [`Request no.: ${v.id}`] : []),
        `Date (the day I leave my bags): ${v.date}`,
        `Name on the booking: ${v.name}`,
        ...(v.route ? [`Route: ${v.route}`] : []),
        ...(v.bags ? [`Bags: ${v.bags}`] : []),
        ...(v.reason ? [`Reason: ${v.reason}`] : []),
        `Expected refund: ${refund}`,
        "",
        "(Just send this mail. We'll email you when the cancellation and refund are done.)",
      ];
  return { subject, body: lines.join("\n") };
}

export const mailtoHref = (m: { subject: string; body: string }) =>
  `mailto:${LB_MAIL}?subject=${encodeURIComponent(m.subject)}&body=${encodeURIComponent(m.body)}`;

/** Days from today (JST) to the service date: free cancellation at 7 or more (2026-11-24 社長決定). */
export function lbCancelRefund(date: string, today: string): "full" | "none" | "past" {
  const d = Date.parse(`${date}T00:00:00Z`);
  const t = Date.parse(`${today}T00:00:00Z`);
  if (Number.isNaN(d) || Number.isNaN(t)) return "none";
  const days = Math.round((d - t) / 86400_000);
  if (days < 0) return "past";
  return days >= 7 ? "full" : "none";
}
