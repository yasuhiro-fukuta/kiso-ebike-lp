/** Server-only: send the booking confirmation email once, from Gmail.
 *  Needs GMAIL_USER (e.g. ravnicaguild@gmail.com) and GMAIL_APP_PASSWORD (a Google app password).
 *  Without them nothing is sent and the page still shows the confirmation.
 *  "Sent" is remembered on the Stripe PaymentIntent (metadata confirm_mail=1), so reloads never resend. */
import nodemailer from "nodemailer";
import { CANCEL_POLICY, CONSENT_FORM_URL, HOURS, SIZE_LABEL, spotLabel, yen, type Lang } from "../app/ebike-booking";
import { stripe } from "./ebike-stock";
import { cancelUrl } from "./ebike-cancel";

export type PaidBooking = {
  sessionId: string;
  paymentIntent: string;
  lang: Lang;
  date: string;
  large: number;
  small: number;
  start: string;
  finish: string;
  name: string;
  email: string;
  total: number;
  alreadyMailed: boolean;
  cancelLink: string;
};

/** Read a Checkout Session; returns the booking only when Stripe says it is paid. */
export async function loadPaidBooking(sessionId: string | undefined, origin = "https://nakasendo-ebike.com"): Promise<PaidBooking | null> {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key || !sessionId || !/^cs_[A-Za-z0-9_]+$/.test(sessionId)) return null;
  const params = new URLSearchParams();
  params.append("expand[]", "payment_intent");
  const s = await stripe(`/checkout/sessions/${sessionId}?${params}`, key).catch(() => null);
  if (!s || s.payment_status !== "paid" || s.metadata?.service !== "ebike_rental") return null;
  const m = s.metadata as Record<string, string>;
  const lang: Lang = m.lang === "ja" ? "ja" : "en";
  const pi = s.payment_intent && typeof s.payment_intent === "object" ? s.payment_intent : null;
  return {
    sessionId,
    paymentIntent: pi?.id ?? String(s.payment_intent ?? ""),
    lang,
    date: m.date,
    large: Number(m.large) || 0,
    small: Number(m.small) || 0,
    start: spotLabel(m.start_id, m.start, lang),
    finish: spotLabel(m.finish_id, m.finish, lang),
    name: m.name || s.customer_details?.name || "",
    email: s.customer_details?.email || m.email,
    total: Number(s.amount_total) || 0,
    alreadyMailed: pi?.metadata?.confirm_mail === "1",
    cancelLink: cancelUrl(origin, pi?.id ?? String(s.payment_intent ?? ""), lang),
  };
}

export function confirmText(b: PaidBooking) {
  const ja = b.lang === "ja";
  const bikes = [
    b.large ? `${SIZE_LABEL.large[b.lang]} × ${b.large}` : "",
    b.small ? `${SIZE_LABEL.small[b.lang]} × ${b.small}` : "",
  ].filter(Boolean).join("\n  ");
  if (ja) {
    return {
      subject: `【予約確定】E-bikeレンタル ${b.date}（Kiso Ride）`,
      body: `${b.name} 様

E-bikeレンタルのご予約が確定しました。お支払いありがとうございます。

■ ご予約内容
日付：${b.date}（${HOURS.ja}）
自転車：
  ${bikes}
出発：${b.start}
到着：${b.finish}
お支払い：${yen(b.total)}（支払い済み）

■ 次にすること（1つだけ）
同意書フォームを送ってください。送ると鍵の番号がメールで届きます。
${CONSENT_FORM_URL}

■ 当日
当日の朝、自転車の置き場所をメールでお知らせします。乗り方・返し方：https://nakasendo-ebike.com/ja/ride
コースのナビ：https://nakasendo-ebike.com/navi

■ キャンセル
${CANCEL_POLICY.ja}
キャンセルはこちら（返金額が出て、その場で返金されます）：${b.cancelLink}
日付などの変更はこのメールにご返信ください。

テキストのご返信は原則6時間以内です。当日のお急ぎはお電話ください（+81 90-3839-2354、WhatsApp通話可）。

Yakkun / Beyond Nakasendo（Kiso Ride）
https://nakasendo-ebike.com`,
    };
  }
  return {
    subject: `Booking confirmed: e-bike rental on ${b.date} (Kiso Ride)`,
    body: `Hi ${b.name},

Your e-bike rental is confirmed. Thank you for your payment.

BOOKING
Date: ${b.date} (${HOURS.en})
Bikes:
  ${bikes}
Start: ${b.start}
Finish: ${b.finish}
Paid: ${yen(b.total)}

ONE THING TO DO NOW
Please send the short consent form. Your lock code arrives by email right after.
${CONSENT_FORM_URL}

ON THE DAY
On the morning of your ride we email you where your bikes are. How to ride and return: https://nakasendo-ebike.com/ride
Route guide: https://nakasendo-ebike.com/navi

CANCELLATION
${CANCEL_POLICY.en}
To cancel (you see your refund and get it right away): ${b.cancelLink}
To change the date or details, just reply to this email.

We usually reply to text within 6 hours. Urgent on the day? Call us: +81 90-3839-2354 (WhatsApp call OK).

Yakkun / Beyond Nakasendo (Kiso Ride)
https://nakasendo-ebike.com`,
  };
}

/** Send the confirmation once. Returns "sent", "already", "off" (no Gmail settings) or "failed". */
export async function sendConfirmOnce(b: PaidBooking): Promise<"sent" | "already" | "off" | "failed"> {
  if (b.alreadyMailed) return "already";
  const user = process.env.GMAIL_USER;
  const pass = process.env.GMAIL_APP_PASSWORD;
  const key = process.env.STRIPE_SECRET_KEY;
  if (!user || !pass || !key) return "off";
  try {
    // Mark first, so two page loads at the same moment can't both send.
    const mark = new URLSearchParams({ "metadata[confirm_mail]": "1" });
    await stripe(`/payment_intents/${b.paymentIntent}`, key, { method: "POST", body: mark });
    const t = confirmText(b);
    const transport = nodemailer.createTransport({ service: "gmail", auth: { user, pass } });
    await transport.sendMail({
      from: `"Beyond Nakasendo (Kiso Ride)" <${user}>`,
      to: b.email,
      bcc: user, // a copy to our own inbox = the booking record
      replyTo: user,
      subject: t.subject,
      text: t.body,
    });
    return "sent";
  } catch {
    // Let the next page load retry.
    const undo = new URLSearchParams({ "metadata[confirm_mail]": "" });
    await stripe(`/payment_intents/${b.paymentIntent}`, key, { method: "POST", body: undo }).catch(() => null);
    return "failed";
  }
}
