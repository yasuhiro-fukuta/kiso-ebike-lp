/** Guide tour requests: the code carried by the pay link, and the mails the guest sends. Browser + server. */
import { TOURS, tourOf, priceText, type TourId } from "../app/guide-booking";
import { yen, type Lang } from "../app/ebike-booking";

export const GUIDE_MAIL = "ravnicaguild@gmail.com";

export type GuideReq = { id: string; lang: Lang; tour: TourId; date: string; riders: number; name: string; email?: string; stay?: string; note?: string; payBy?: string };

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const enc = (s: string) => {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const dec = (s: string) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)));

export function encodeGuide(r: GuideReq): string {
  const o: Record<string, unknown> = { i: r.id, l: r.lang, t: r.tour, d: r.date, n: r.riders, m: r.name };
  if (r.stay) o.s = r.stay;
  if (r.note) o.x = r.note;
  if (r.email) o.e = r.email;
  if (r.payBy) o.v = r.payBy;
  return enc(JSON.stringify(o));
}

export function decodeGuide(code: string | undefined | null): GuideReq | null {
  if (!code || code.length > 3000 || !/^[A-Za-z0-9_-]+$/.test(code)) return null;
  try {
    const o = JSON.parse(dec(code));
    const s = (v: unknown, max = 80) => (typeof v === "string" ? v.slice(0, max) : "");
    const tour = tourOf(o.t);
    const r: GuideReq = {
      id: s(o.i, 20),
      lang: o.l === "ja" ? "ja" : "en",
      tour: (tour?.id ?? "downhill") as TourId,
      date: s(o.d, 10),
      riders: Number(o.n),
      name: s(o.m),
      stay: s(o.s) || undefined,
      note: s(o.x, 300) || undefined,
      email: s(o.e, 120) || undefined,
      payBy: s(o.v, 30) || undefined,
    };
    if (r.email && !EMAIL_RE.test(r.email)) return null;
    if (r.payBy && Number.isNaN(Date.parse(r.payBy))) return null;
    if (!tour || !/^GT-\d{4}-[A-Z0-9]{4}$/.test(r.id) || !/^\d{4}-\d{2}-\d{2}$/.test(r.date) || !r.name) return null;
    if (!Number.isInteger(r.riders) || r.riders < tour.minRiders || r.riders > tour.maxRiders) return null;
    return r;
  } catch {
    return null;
  }
}

export function newGuideId(now = new Date()): string {
  const jst = new Date(now.getTime() + 9 * 3600_000);
  const mmdd = `${String(jst.getUTCMonth() + 1).padStart(2, "0")}${String(jst.getUTCDate()).padStart(2, "0")}`;
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const rnd = new Uint8Array(4);
  crypto.getRandomValues(rnd);
  return `GT-${mmdd}-${[...rnd].map((x) => abc[x % abc.length]).join("")}`;
}

export const mailtoGuide = (m: { subject: string; body: string }) =>
  `mailto:${GUIDE_MAIL}?subject=${encodeURIComponent(m.subject)}&body=${encodeURIComponent(m.body)}`;

/** The request the guest sends from their own mail app. */
export function guideRequestMail(r: GuideReq) {
  const ja = r.lang === "ja";
  const t = TOURS.find((x) => x.id === r.tour)!;
  const subject = ja
    ? `【ガイド依頼】${t.name.ja} ${r.date} ${r.riders}名（${r.id}）`
    : `Guided tour request: ${t.name.en}, ${r.date}, ${r.riders} rider${r.riders > 1 ? "s" : ""} (${r.id})`;
  const lines = ja
    ? [
        "Beyond Nakasendo（Kiso Ride）御中",
        "",
        "下の内容でガイドツアーをお願いします。",
        "",
        `受付番号：${r.id}`,
        `ツアー：${t.name.ja}`,
        `日付：${r.date}`,
        `人数：${r.riders}名`,
        `氏名：${r.name}`,
        ...(r.email ? [`メール：${r.email}`] : []),
        ...(r.stay ? [`前夜・当日の宿：${r.stay}`] : []),
        ...(r.note ? [`連絡事項：${r.note}`] : []),
        `料金の目安：${priceText(t, r.riders, "ja")}`,
        "",
        "（このまま送信してください。日程を確かめて、お支払いのリンクをメールでお送りします。お支払いで予約が確定します。）",
      ]
    : [
        "Hello Beyond Nakasendo (Kiso Ride),",
        "",
        "I'd like to book a guided tour as below.",
        "",
        `Request no.: ${r.id}`,
        `Tour: ${t.name.en}`,
        `Date: ${r.date}`,
        `Riders: ${r.riders}`,
        `Name: ${r.name}`,
        ...(r.email ? [`Email: ${r.email}`] : []),
        ...(r.stay ? [`Where we stay: ${r.stay}`] : []),
        ...(r.note ? [`Notes: ${r.note}`] : []),
        `Estimated price: ${priceText(t, r.riders, "en")}`,
        "",
        "(Just send this mail. We check the day and email you a payment link. Your booking is confirmed when you pay.)",
      ];
  return { subject, body: lines.join("\n") };
}

/** Refund by the shared rule (2026-11-06): 3+ days full, 1–2 days half, the day or later none. */
export function guideRefund(date: string, today: string): "full" | "half" | "none" | "past" {
  const d = Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000);
  if (Number.isNaN(d)) return "none";
  if (d < 0) return "past";
  return d >= 3 ? "full" : d >= 1 ? "half" : "none";
}

export function guideCancelMail(lang: Lang, v: { id?: string; date: string; name: string; tour: string; reason: string }, refund: string) {
  const ja = lang === "ja";
  const t = tourOf(v.tour);
  const subject = ja ? `【キャンセル依頼】ガイドツアー ${v.date} ${v.name}${v.id ? `（${v.id}）` : ""}` : `Cancellation request: guided tour ${v.date}, ${v.name}${v.id ? ` (${v.id})` : ""}`;
  const lines = ja
    ? [
        "Beyond Nakasendo（Kiso Ride）御中",
        "",
        "下のガイドツアーのキャンセルをお願いします。",
        "",
        ...(v.id ? [`受付番号：${v.id}`] : []),
        `日付：${v.date}`,
        `氏名（予約の名前）：${v.name}`,
        ...(t ? [`ツアー：${t.name.ja}`] : []),
        ...(v.reason ? [`理由：${v.reason}`] : []),
        `返金の目安：${refund}`,
        "",
        "（このまま送信してください。キャンセルの完了と返金額をメールでお知らせします。）",
      ]
    : [
        "Hello Beyond Nakasendo (Kiso Ride),",
        "",
        "Please cancel my guided tour below.",
        "",
        ...(v.id ? [`Request no.: ${v.id}`] : []),
        `Date: ${v.date}`,
        `Name on the booking: ${v.name}`,
        ...(t ? [`Tour: ${t.name.en}`] : []),
        ...(v.reason ? [`Reason: ${v.reason}`] : []),
        `Expected refund: ${refund}`,
        "",
        "(Just send this mail. We'll email you when the cancellation and refund are done.)",
      ];
  return { subject, body: lines.join("\n") };
}

export { yen };

/** Pay-by time set when we accept: 48 hours later, but no later than 23:00 (JST) the day before the tour. */
export function payDeadline(date: string, now = new Date()): string {
  const in48 = now.getTime() + 48 * 3600_000;
  const eve = Date.parse(`${date}T23:00:00+09:00`) - 86400_000;
  const t = new Date(Math.min(in48, eve) + 9 * 3600_000);
  return `${t.toISOString().slice(0, 16)}+09:00`;
}
export const payExpired = (payBy: string | undefined, now = Date.now()) => !!payBy && now > Date.parse(payBy);
export const payByText = (payBy: string, lang: Lang) => {
  const [d, hm] = payBy.slice(0, 16).split("T");
  return lang === "ja" ? `${d} ${hm}（日本時間）まで` : `by ${hm} on ${d} (Japan time)`;
};
