/** Server only: cancel a PAID luggage-bus or guided-tour booking from the link in the confirmation email.
 *  Same shape as the e-bike cancel (ebike-cancel.ts): signed link → refund by the rule (once) →
 *  mark the PaymentIntent cancelled (frees the seat / van space) → email the guest → tell d2.
 *  Rules (written on each site):
 *    luggage bus  : 7+ days before the first day = full, otherwise none (CANCEL_POLICY in luggage-bus.ts)
 *    guided tour  : 3+ days before = full, 1–2 days = half, on the day = none (GUIDE_CANCEL_POLICY) */
import crypto from "node:crypto";
import { stripeBase } from "./stripe-base";
import { mailTransport } from "./mailer";
import { stripe } from "./ebike-stock";
import { sendD2 } from "./d2";
import { jstNow, yen, type Lang } from "../app/ebike-booking";

export type PaidKind = "lb" | "guide";
const SERVICE: Record<PaidKind, string> = { lb: "luggage_bus", guide: "guide_tour" };

export function paidCancelToken(kind: PaidKind, pi: string): string {
  const secret = process.env.STRIPE_SECRET_KEY ?? "";
  return crypto.createHmac("sha256", secret).update(`${kind}-cancel:${pi}`).digest("hex").slice(0, 32);
}
function tokenOk(kind: PaidKind, pi: string, token: string): boolean {
  const a = Buffer.from(paidCancelToken(kind, pi));
  const b = Buffer.from(String(token ?? ""));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** Link put in the confirmation email. origin = the site the guest booked on. */
export function paidCancelUrl(kind: PaidKind, origin: string, pi: string, lang: Lang): string {
  const path = kind === "lb" ? "/cancel" : "/guided/cancel";
  return `${origin}${lang === "ja" ? "/ja" : ""}${path}?b=${pi}&t=${paidCancelToken(kind, pi)}`;
}

/** Whole days from today (Japan time) to the date. 0 = today, negative = past. */
export function daysUntil(date: string, now = Date.now()): number {
  return Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${jstNow(now).today}T00:00:00Z`)) / 86400000);
}

export function paidRefundFor(kind: PaidKind, paid: number, date: string, now = Date.now()) {
  const d = daysUntil(date, now);
  const rate = kind === "lb" ? (d >= 7 ? 1 : 0) : d >= 3 ? 1 : d >= 1 ? 0.5 : 0;
  const rule: "full" | "half" | "none" = rate === 1 ? "full" : rate > 0 ? "half" : "none";
  return { days: d, rate, rule, amount: Math.min(paid, Math.floor(paid * rate)) };
}

export type PaidCancelView = {
  kind: PaidKind;
  paymentIntent: string;
  lang: Lang;
  reqId: string;
  date: string;
  what: string; // route (LB) or tour id (guide)
  qty: number; // bags or riders
  name: string;
  email: string;
  paid: number;
  alreadyRefunded: number;
  cancelled: boolean;
  refundAmount: number;
  refundRule: "full" | "half" | "none";
};

export async function loadPaidForCancel(kind: PaidKind, pi: string | undefined, token: string | undefined): Promise<PaidCancelView | null> {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key || !pi || !/^pi_[A-Za-z0-9_]+$/.test(pi) || !tokenOk(kind, pi, token ?? "")) return null;
  const params = new URLSearchParams();
  params.append("expand[]", "latest_charge");
  const p = await stripe(`/payment_intents/${pi}?${params}`, key).catch(() => null);
  if (!p || p.status !== "succeeded" || p.metadata?.service !== SERVICE[kind]) return null;
  const m = p.metadata as Record<string, string>;
  const ch = p.latest_charge && typeof p.latest_charge === "object" ? p.latest_charge : null;
  const paid = Number(p.amount_received ?? p.amount) || 0;
  const already = Number(ch?.amount_refunded ?? 0) || 0;
  const date = m.date || m.d1_date || "";
  const r = paidRefundFor(kind, paid, date);
  const route =
    kind === "lb"
      ? (m.legs ?? "").split(";").filter(Boolean).length > 1
        ? Array.from({ length: (m.legs ?? "").split(";").filter(Boolean).length }, (_, i) => `${m[`d${i + 1}_date`] ?? ""} ${m[`d${i + 1}_from`] ?? ""} → ${m[`d${i + 1}_to`] ?? ""}`).join(" / ")
        : `${m.from ?? ""} → ${m.to ?? ""}`
      : m.tour ?? "";
  return {
    kind,
    paymentIntent: pi,
    lang: m.lang === "ja" ? "ja" : "en",
    reqId: m.req_id ?? "",
    date,
    what: route,
    qty: Number(kind === "lb" ? m.bags : m.riders) || 0,
    name: m.name ?? "",
    email: m.email || ch?.billing_details?.email || p.receipt_email || "",
    paid,
    alreadyRefunded: already,
    cancelled: m.cancelled === "1",
    refundAmount: Math.max(0, Math.min(r.amount, paid - already)),
    refundRule: r.rule,
  };
}

export async function cancelPaid(v: PaidCancelView): Promise<{ ok: true; refunded: number } | { ok: false; error: string }> {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return { ok: false, error: "unavailable" };
  if (v.cancelled) return { ok: true, refunded: v.alreadyRefunded };
  try {
    if (v.refundAmount > 0) {
      const body = new URLSearchParams({
        payment_intent: v.paymentIntent,
        amount: String(v.refundAmount),
        reason: "requested_by_customer",
        "metadata[source]": `${v.kind}_cancel_page`,
        "metadata[rule]": v.refundRule,
      });
      // Same key every time → Stripe makes at most one refund for this booking.
      const res = await fetch(`${stripeBase()}/refunds`, {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/x-www-form-urlencoded", "Idempotency-Key": `${v.kind}-cancel-${v.paymentIntent}` },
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
    await mailPaidCancel(v).catch(() => null);
    await sendD2({
      source: v.kind === "lb" ? "SITE_LB" : "SITE_GUIDE",
      kind: "refunded",
      ref: v.reqId,
      item: v.kind === "lb" ? "LUGGAGE" : v.what === "morning" ? "GUIDE_MORNING" : "GUIDE_DOWNHILL",
      name: v.name,
      payment: { id: v.paymentIntent, amount: v.paid, refunded: v.alreadyRefunded + v.refundAmount },
      note: `お客様が確認メールのリンクから取消（返金 ${v.refundAmount}円・${v.refundRule}）`,
    });
    return { ok: true, refunded: v.refundAmount };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "failed" };
  }
}

async function mailPaidCancel(v: PaidCancelView) {
  const user = process.env.GMAIL_USER;
  const pass = process.env.GMAIL_APP_PASSWORD;
  if (!user || !pass || !v.email) return;
  const ja = v.lang === "ja";
  const lb = v.kind === "lb";
  const noneReason = lb ? (ja ? "利用日の6日前以降のキャンセルのため" : "cancelled 6 days or less before the date") : ja ? "ツアー当日以降のキャンセルのため" : "cancelled on or after the day of the tour";
  const refundLine = ja
    ? v.refundAmount > 0
      ? `返金：${yen(v.refundAmount)}（お支払い ${yen(v.paid)} のうち${v.refundRule === "full" ? "全額" : "半額"}）。カード会社によって、口座に戻るまで数日かかります。`
      : `返金：なし（${noneReason}）`
    : v.refundAmount > 0
      ? `Refund: ${yen(v.refundAmount)} (${v.refundRule === "full" ? "full" : "50%"} of ${yen(v.paid)} paid). It may take a few days to appear on your card.`
      : `Refund: none (${noneReason}).`;
  const svc = lb ? (ja ? "ラゲッジバス" : "Luggage Bus") : ja ? "ガイドツアー" : "guided tour";
  const sign = lb ? "Yakkun / Luggage Bus Nakasendo" : "Yakkun / Beyond Nakasendo\nhttps://nakasendo-ebike.com";
  const subject = ja ? `【キャンセル完了】${svc} ${v.date}（${v.reqId}）` : `Cancelled: ${svc} on ${v.date} (${v.reqId})`;
  const body = ja
    ? `${v.name} 様\n\n${svc}（${v.date}、受付番号 ${v.reqId}）のキャンセルを承りました。\n${refundLine}\n\nまたのご利用をお待ちしています。\n\n${sign}`
    : `Hi ${v.name},\n\nYour ${svc} on ${v.date} (request no. ${v.reqId}) is cancelled.\n${refundLine}\n\nHope to see you another time.\n\n${sign}`;
  const from = lb ? `"Luggage Bus Nakasendo" <${user}>` : `"Beyond Nakasendo (Kiso Ride)" <${user}>`;
  await mailTransport(user, pass).sendMail({ from, to: v.email, bcc: user, replyTo: user, subject, text: body });
}
