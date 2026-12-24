/** Server only: after payment, send the luggage-bus confirmation email once (Gmail).
 *  "Sent" is remembered on the PaymentIntent (metadata confirm_mail=1), so reloads never resend. */
import { stripe } from "./ebike-stock";
import { mailTransport } from "./mailer";
import { lbSite } from "./lb-accept";
import { CANCEL_POLICY, DROP_BY, ARRIVE_BY } from "../app/luggage-bus";
import { yenText } from "./lb-request";
import { paidCancelUrl } from "./paid-cancel";

type Lang = "en" | "ja";
export type PaidLb = {
  paymentIntent: string;
  lang: Lang;
  reqId: string;
  name: string;
  email: string;
  bags: number;
  legs: { date: string; from: string; to: string; nextDay: boolean }[];
  total: number;
  alreadyMailed: boolean;
  cancelLink: string;
  meta: Record<string, string>;
};

export async function loadPaidLb(sessionId: string | undefined, host: string): Promise<PaidLb | null> {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key || !sessionId || !/^cs_[A-Za-z0-9_]+$/.test(sessionId)) return null;
  const params = new URLSearchParams();
  params.append("expand[]", "payment_intent");
  const s = await stripe(`/checkout/sessions/${sessionId}?${params}`, key).catch(() => null);
  if (!s || s.payment_status !== "paid" || s.metadata?.service !== "luggage_bus") return null;
  const m = s.metadata as Record<string, string>;
  const pi = s.payment_intent && typeof s.payment_intent === "object" ? s.payment_intent : null;
  const lang: Lang = m.lang === "ja" ? "ja" : "en";
  const nextDays = (m.legs ?? "").split(";").filter(Boolean).map((x) => x.split("|")[2] === "1");
  const n = Math.max(1, nextDays.length);
  const legs =
    n > 1
      ? Array.from({ length: n }, (_, i) => ({ date: m[`d${i + 1}_date`] ?? "", from: m[`d${i + 1}_from`] ?? "", to: m[`d${i + 1}_to`] ?? "", nextDay: nextDays[i] ?? false }))
      : [{ date: m.date, from: m.from, to: m.to, nextDay: m.delivery === "next_day" }];
  const q = new URLSearchParams({ id: m.req_id ?? "", date: legs[0].date, name: m.name ?? "", route: legs.map((l) => `${l.from} → ${l.to}`).join(" / "), bags: m.bags ?? "" });
  return {
    paymentIntent: pi?.id ?? String(s.payment_intent ?? ""),
    lang,
    reqId: m.req_id ?? "",
    name: m.name || s.customer_details?.name || "",
    email: (s.metadata?.email as string | undefined) || s.customer_details?.email || "",
    bags: Number(m.bags) || 0,
    legs,
    total: Number(s.amount_total) || 0,
    alreadyMailed: pi?.metadata?.confirm_mail === "1",
    // 支払い済みの予約は、署名つきリンクでその場で取消・規定どおり返金（12/17）。支払いIDが取れないときだけ旧の依頼フォーム。
    cancelLink: pi?.id ? paidCancelUrl("lb", lbSite(host), pi.id, lang) : `${lbSite(host)}${lang === "ja" ? "/ja" : ""}/cancel?${q}`,
    meta: m,
  };
}

export function lbConfirmText(b: PaidLb) {
  const multi = b.legs.length > 1;
  const ja = b.lang === "ja";
  const rows = b.legs.map((l, i) =>
    ja
      ? `${multi ? `${i + 1}日目 ` : ""}${l.date} ${l.from} → ${l.to}（${l.nextDay ? `翌日の${ARRIVE_BY}まで` : `当日の${ARRIVE_BY}まで`}に届けます）`
      : `${multi ? `Day ${i + 1}: ` : ""}${l.date} ${l.from} → ${l.to} (arrives by ${ARRIVE_BY} ${l.nextDay ? "the next day" : "the same day"})`,
  );
  if (ja)
    return {
      subject: `【予約確定】ラゲッジバス ${b.legs[0].date}${multi ? `〜${b.legs[b.legs.length - 1].date}` : ""}（${b.reqId}）`,
      body: `${b.name} 様

ラゲッジバス中山道のご予約が確定しました。お支払いありがとうございます。

■ ご予約内容
受付番号：${b.reqId}
荷物：${b.bags}個
${rows.join("\n")}
お支払い：${yenText(b.total)}（支払い済み）

■ 荷物の写真
荷物1個につき1枚、このメールへの返信に添付して送ってください。

■ 当日
朝${DROP_BY}まで（前日の夕方でも可）に、宿のフロントか玄関、または駅に荷物を置いてください。駅の預かり料は現地払いです。
出発と届け先の宿には、こちらから連絡します。

■ キャンセル
${CANCEL_POLICY.ja}
キャンセルはこちら（規定どおりの返金がその場で行われます）：${b.cancelLink}
日付などの変更はこのメールにご返信ください。

テキストのご返信は原則6時間以内です。当日のお急ぎはお電話ください（+81 90-3839-2354、WhatsApp通話可）。

Yakkun / Luggage Bus Nakasendo`,
    };
  return {
    subject: `Booking confirmed: Luggage Bus ${b.legs[0].date}${multi ? `–${b.legs[b.legs.length - 1].date}` : ""} (${b.reqId})`,
    body: `Hi ${b.name},

Your Luggage Bus Nakasendo booking is confirmed. Thank you for your payment.

BOOKING
Request no.: ${b.reqId}
Bags: ${b.bags}
${rows.join("\n")}
Paid: ${yenText(b.total)}

PHOTOS OF YOUR BAGS
Please reply to this email with one photo per bag attached.

ON THE DAY
Leave your bags at your inn's front desk or entrance, or at your stop, by ${DROP_BY} (or the evening before). Station holding fees are paid on the spot.
We let your inns know ahead of time.

CANCELLATION
${CANCEL_POLICY.en}
To cancel (refunded by the policy above, right away): ${b.cancelLink}
To change the date or details, just reply to this email.

We usually reply to messages within 6 hours. Urgent on the day? Call us: +81 90-3839-2354 (WhatsApp calls OK).

Yakkun / Luggage Bus Nakasendo`,
  };
}

export async function sendLbConfirmOnce(b: PaidLb): Promise<"sent" | "already" | "off" | "failed"> {
  if (b.alreadyMailed) return "already";
  const user = process.env.GMAIL_USER;
  const pass = process.env.GMAIL_APP_PASSWORD;
  const key = process.env.STRIPE_SECRET_KEY;
  if (!user || !pass || !key || !b.email) return "off";
  try {
    await stripe(`/payment_intents/${b.paymentIntent}`, key, { method: "POST", body: new URLSearchParams({ "metadata[confirm_mail]": "1", "metadata[email]": b.email }) });
    const t = lbConfirmText(b);
    await mailTransport(user, pass).sendMail({ from: `"Luggage Bus Nakasendo" <${user}>`, to: b.email, bcc: user, replyTo: user, subject: t.subject, text: t.body });
    return "sent";
  } catch {
    await stripe(`/payment_intents/${b.paymentIntent}`, key, { method: "POST", body: new URLSearchParams({ "metadata[confirm_mail]": "" }) }).catch(() => null);
    return "failed";
  }
}
