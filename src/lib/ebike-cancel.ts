/** Server-only: e-bike cancellation — signed links, refund amount by rule, Stripe refund, emails.
 *  Refund rule (2026-11-06 decision, all services): 3+ days before the ride = full,
 *  1–2 days before = half, on the day or later = none. Days are counted in Japan time. */
import crypto from "node:crypto";
import { stripeBase } from "./stripe-base";
import { mailTransport } from "./mailer";
import { jstNow, spotLabel, yen, type Lang } from "../app/ebike-booking";
import { stripe } from "./ebike-stock";
import { sendD2 } from "./d2";

/** Signature for the cancel link, so only the person who got the confirmation email can cancel. */
export function cancelToken(paymentIntent: string): string {
  const secret = process.env.STRIPE_SECRET_KEY ?? "";
  return crypto.createHmac("sha256", secret).update(`ebike-cancel:${paymentIntent}`).digest("hex").slice(0, 32);
}
export function tokenOk(paymentIntent: string, token: string): boolean {
  const a = Buffer.from(cancelToken(paymentIntent));
  const b = Buffer.from(String(token ?? ""));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
export function cancelUrl(origin: string, paymentIntent: string, lang: Lang): string {
  return `${origin}${lang === "ja" ? "/ja" : ""}/rental/cancel?b=${paymentIntent}&t=${cancelToken(paymentIntent)}`;
}

/** Whole days from today (Japan time) to the ride date. 0 = the ride is today, negative = past. */
export function daysBefore(rideDate: string, now = Date.now()): number {
  const today = Date.parse(`${jstNow(now).today}T00:00:00Z`);
  const ride = Date.parse(`${rideDate}T00:00:00Z`);
  return Math.round((ride - today) / 86400000);
}

/** Refund for a paid amount, by the rule. Integer yen, never more than paid. */
export function refundFor(paid: number, rideDate: string, now = Date.now()) {
  const d = daysBefore(rideDate, now);
  const rate = d >= 3 ? 1 : d >= 1 ? 0.5 : 0;
  const amount = Math.min(paid, Math.floor(paid * rate));
  const rule = d >= 3 ? "full" : d >= 1 ? "half" : "none";
  return { days: d, rate, amount, rule } as const;
}

export type CancelView = {
  paymentIntent: string;
  lang: Lang;
  date: string;
  large: number;
  small: number;
  start: string;
  finish: string;
  name: string;
  email: string;
  paid: number;
  alreadyRefunded: number;
  cancelled: boolean;
  refundAmount: number;
  refundRule: "full" | "half" | "none";
};

/** Read the booking behind a cancel link. Null when the link is wrong or it isn't an e-bike booking. */
export async function loadForCancel(pi: string | undefined, token: string | undefined): Promise<CancelView | null> {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key || !pi || !/^pi_[A-Za-z0-9_]+$/.test(pi) || !tokenOk(pi, token ?? "")) return null;
  const params = new URLSearchParams();
  params.append("expand[]", "latest_charge");
  const p = await stripe(`/payment_intents/${pi}?${params}`, key).catch(() => null);
  if (!p || p.status !== "succeeded" || p.metadata?.service !== "ebike_rental") return null;
  const m = p.metadata as Record<string, string>;
  const lang: Lang = m.lang === "ja" ? "ja" : "en";
  const ch = p.latest_charge && typeof p.latest_charge === "object" ? p.latest_charge : null;
  const paid = Number(p.amount_received ?? p.amount) || 0;
  const already = Number(ch?.amount_refunded ?? 0) || 0;
  const r = refundFor(paid, m.date);
  return {
    paymentIntent: pi,
    lang,
    date: m.date,
    large: Number(m.large) || 0,
    small: Number(m.small) || 0,
    start: spotLabel(m.start_id, m.start, lang),
    finish: spotLabel(m.finish_id, m.finish, lang),
    name: m.name ?? "",
    email: m.email ?? "",
    paid,
    alreadyRefunded: already,
    cancelled: m.cancelled === "1",
    refundAmount: Math.max(0, Math.min(r.amount, paid - already)),
    refundRule: r.rule,
  };
}

/** Cancel: refund by rule (once), mark the booking cancelled so the bikes free up, email the guest. */
export async function cancelBooking(v: CancelView): Promise<{ ok: true; refunded: number } | { ok: false; error: string }> {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return { ok: false, error: "unavailable" };
  if (v.cancelled) return { ok: true, refunded: v.alreadyRefunded };
  try {
    if (v.refundAmount > 0) {
      const body = new URLSearchParams({
        payment_intent: v.paymentIntent,
        amount: String(v.refundAmount),
        reason: "requested_by_customer",
        "metadata[source]": "ebike_cancel_page",
        "metadata[rule]": v.refundRule,
      });
      // Same key every time → Stripe makes at most one refund for this booking.
      const res = await fetch(`${stripeBase()}/refunds`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/x-www-form-urlencoded",
          "Idempotency-Key": `ebike-cancel-${v.paymentIntent}`,
        },
        body,
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        return { ok: false, error: j?.error?.message ?? `refund ${res.status}` };
      }
    }
    const mark = new URLSearchParams({
      "metadata[cancelled]": "1",
      "metadata[cancelled_at]": new Date().toISOString(),
      "metadata[refund_amount]": String(v.refundAmount),
      "metadata[refund_rule]": v.refundRule,
    });
    await stripe(`/payment_intents/${v.paymentIntent}`, key, { method: "POST", body: mark });
    await mailCancel(v).catch(() => null);
    await sendD2({ source: "SITE_EBIKE", kind: "refunded", ref: v.paymentIntent, item: "EBIKE", payment: { id: v.paymentIntent, amount: v.paid, refunded: v.alreadyRefunded + v.refundAmount } });
    return { ok: true, refunded: v.refundAmount };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "failed" };
  }
}

async function mailCancel(v: CancelView) {
  const user = process.env.GMAIL_USER;
  const pass = process.env.GMAIL_APP_PASSWORD;
  if (!user || !pass || !v.email) return;
  const ja = v.lang === "ja";
  const refundLine = ja
    ? v.refundAmount > 0
      ? `返金：${yen(v.refundAmount)}（お支払い ${yen(v.paid)} のうち${v.refundRule === "full" ? "全額" : "半額"}）。カード会社によって、口座に戻るまで数日かかります。`
      : `返金：なし（利用日の当日以降のキャンセルのため）`
    : v.refundAmount > 0
      ? `Refund: ${yen(v.refundAmount)} (${v.refundRule === "full" ? "full" : "50%"} of ${yen(v.paid)} paid). It may take a few days to appear on your card.`
      : `Refund: none (cancelled on or after the day of the ride).`;
  const subject = ja ? `【キャンセル完了】E-bikeレンタル ${v.date}（Kiso Ride）` : `Cancelled: e-bike rental on ${v.date} (Kiso Ride)`;
  const body = ja
    ? `${v.name} 様\n\nE-bikeレンタル（${v.date}、${v.start} → ${v.finish}）のキャンセルを承りました。\n${refundLine}\n\nまたのご利用をお待ちしています。\n\nYakkun / Beyond Nakasendo（Kiso Ride）\nhttps://nakasendo-ebike.com`
    : `Hi ${v.name},\n\nYour e-bike rental on ${v.date} (${v.start} → ${v.finish}) is cancelled.\n${refundLine}\n\nHope to see you another time.\n\nYakkun / Beyond Nakasendo (Kiso Ride)\nhttps://nakasendo-ebike.com`;
  const t = mailTransport(user, pass);
  await t.sendMail({ from: `"Beyond Nakasendo (Kiso Ride)" <${user}>`, to: v.email, bcc: user, replyTo: user, subject, text: body });
}
