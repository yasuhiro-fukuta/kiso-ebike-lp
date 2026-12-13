/** Luggage Bus booking requests (2026-12-13 社長の機能一覧):
 *  予約＝サイトで空きを見て、Gmailで予約依頼（本文は自動で入る）→
 *  受ける場合だけ、こちらから支払いリンクをメールで返す → 支払いページで正式予約・決済。
 *  キャンセル＝サイトのキャンセル依頼ページから、Gmailでキャンセル依頼（本文は自動で入る）。
 *  This file runs in the browser and on the server (no Node APIs). */

export type Lang = "en" | "ja";
export const LB_MAIL = "ravnicaguild@gmail.com";

/** Everything we need to rebuild the booking later (the pay link carries this). */
export type LbReq = {
  id: string;
  lang: Lang;
  date: string;
  from: string;
  to: string;
  bags: number;
  name: string;
  fromBooking?: string;
  toBooking?: string;
  fromPlace?: string;
  toPlace?: string;
};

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
  const o: Record<string, unknown> = { i: r.id, l: r.lang, d: r.date, f: r.from, t: r.to, b: r.bags, n: r.name };
  if (r.fromBooking) o.fb = r.fromBooking;
  if (r.toBooking) o.tb = r.toBooking;
  if (r.fromPlace) o.fp = r.fromPlace;
  if (r.toPlace) o.tp = r.toPlace;
  return b64urlEncode(JSON.stringify(o));
}

export function decodeReq(code: string | undefined | null): LbReq | null {
  if (!code || code.length > 2000 || !/^[A-Za-z0-9_-]+$/.test(code)) return null;
  try {
    const o = JSON.parse(b64urlDecode(code));
    const s = (v: unknown, max = 80) => (typeof v === "string" ? v.slice(0, max) : "");
    const r: LbReq = {
      id: s(o.i, 20),
      lang: o.l === "ja" ? "ja" : "en",
      date: s(o.d, 10),
      from: s(o.f),
      to: s(o.t),
      bags: Number(o.b),
      name: s(o.n),
      fromBooking: s(o.fb) || undefined,
      toBooking: s(o.tb) || undefined,
      fromPlace: s(o.fp) || undefined,
      toPlace: s(o.tp) || undefined,
    };
    if (!/^LB-\d{4}-[A-Z0-9]{4}$/.test(r.id) || !/^\d{4}-\d{2}-\d{2}$/.test(r.date)) return null;
    if (!Number.isInteger(r.bags) || r.bags < 1 || r.bags > 20 || !r.from || !r.to || !r.name) return null;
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

/** The booking-request mail the guest sends from their own mail app (all filled in). */
export function requestMail(r: LbReq, price: { total: number; list: number; nextDay: boolean }) {
  const ja = r.lang === "ja";
  const from = stop(r.from, r.fromPlace);
  const to = stop(r.to, r.toPlace);
  const subject = ja
    ? `【予約依頼】ラゲッジバス ${r.date} ${r.from} → ${r.to} 荷物${r.bags}個（${r.id}）`
    : `Booking request: Luggage Bus ${r.date} ${r.from} → ${r.to}, ${r.bags} bag${r.bags > 1 ? "s" : ""} (${r.id})`;
  const lines = ja
    ? [
        "ラゲッジバス中山道 御中",
        "",
        "下の内容で荷物運びをお願いします。",
        "",
        `受付番号：${r.id}`,
        `日付（荷物を置く日）：${r.date}`,
        `預ける場所：${from}`,
        ...(r.fromBooking ? [`出発の宿の予約名：${r.fromBooking}`] : []),
        `受け取る場所：${to}`,
        ...(r.toBooking ? [`届け先の宿の予約名：${r.toBooking}`] : []),
        `個数：${r.bags}個`,
        `氏名：${r.name}`,
        `料金の目安：${yenText(price.total)}${price.list > price.total ? `（定価 ${yenText(price.list)}）` : ""}${price.nextDay ? "・翌日のお届け" : ""}`,
        "",
        "（このまま送信してください。空きを確かめて、お支払いのリンクをメールでお送りします。お支払いで予約が確定します。）",
      ]
    : [
        "Hello Luggage Bus Nakasendo,",
        "",
        "I'd like to book luggage transfer as below.",
        "",
        `Request no.: ${r.id}`,
        `Date (the day I leave my bags): ${r.date}`,
        `Drop off at: ${from}`,
        ...(r.fromBooking ? [`Name on the departure inn booking: ${r.fromBooking}`] : []),
        `Collect at: ${to}`,
        ...(r.toBooking ? [`Name on the destination inn booking: ${r.toBooking}`] : []),
        `Bags: ${r.bags}`,
        `Name: ${r.name}`,
        `Estimated price: ${yenText(price.total)}${price.list > price.total ? ` (regular ${yenText(price.list)})` : ""}${price.nextDay ? ", delivered the next day" : ""}`,
        "",
        "(Just send this mail. We check the day and email you a payment link. Your booking is confirmed when you pay.)",
      ];
  return { subject, body: lines.join("\n") };
}

/** The cancellation-request mail (also filled in for the guest). */
export function cancelMail(
  lang: Lang,
  v: { date: string; name: string; route: string; bags: string; reason: string },
  refund: string,
) {
  const ja = lang === "ja";
  const subject = ja
    ? `【キャンセル依頼】ラゲッジバス ${v.date} ${v.name}`
    : `Cancellation request: Luggage Bus ${v.date}, ${v.name}`;
  const lines = ja
    ? [
        "ラゲッジバス中山道 御中",
        "",
        "下の予約のキャンセルをお願いします。",
        "",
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
