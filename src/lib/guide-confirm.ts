/** Server only: after payment, send the guided-tour confirmation email once (Gmail).
 *  "Sent" is remembered on the PaymentIntent (metadata confirm_mail=1), so reloads never resend. */
import { mailTransport } from "./mailer";
import { stripe } from "./ebike-stock";
import { tourOf, GUIDE_CANCEL_POLICY } from "../app/guide-booking";
import { yen, type Lang } from "../app/ebike-booking";
import { paidCancelUrl } from "./paid-cancel";

export type PaidGuide = {
  paymentIntent: string;
  lang: Lang;
  reqId: string;
  tour: string;
  date: string;
  riders: number;
  name: string;
  email: string;
  total: number;
  alreadyMailed: boolean;
  cancelLink: string;
};

export function guideCancelLink(origin: string, g: { lang: Lang; reqId: string; date: string; name: string; tour: string }) {
  const q = new URLSearchParams({ id: g.reqId, date: g.date, name: g.name, tour: g.tour });
  return `${origin}${g.lang === "ja" ? "/ja" : ""}/guided/cancel?${q}`;
}

export async function loadPaidGuide(sessionId: string | undefined, host: string): Promise<PaidGuide | null> {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key || !sessionId || !/^cs_[A-Za-z0-9_]+$/.test(sessionId)) return null;
  const params = new URLSearchParams();
  params.append("expand[]", "payment_intent");
  const s = await stripe(`/checkout/sessions/${sessionId}?${params}`, key).catch(() => null);
  if (!s || s.payment_status !== "paid" || s.metadata?.service !== "guide_tour") return null;
  const m = s.metadata as Record<string, string>;
  const pi = s.payment_intent && typeof s.payment_intent === "object" ? s.payment_intent : null;
  const lang: Lang = m.lang === "ja" ? "ja" : "en";
  const origin = host.includes("nakasendo-ebike.com") ? "https://nakasendo-ebike.com" : `https://${host}`;
  const g = { lang, reqId: m.req_id, date: m.date, name: m.name || s.customer_details?.name || "", tour: m.tour };
  return {
    ...g,
    paymentIntent: pi?.id ?? String(s.payment_intent ?? ""),
    riders: Number(m.riders) || 0,
    email: (s.metadata?.email as string | undefined) || s.customer_details?.email || "",
    total: Number(s.amount_total) || 0,
    alreadyMailed: pi?.metadata?.confirm_mail === "1",
    cancelLink: pi?.id ? paidCancelUrl("guide", origin, pi.id, lang) : guideCancelLink(origin, g),
  };
}

export function guideConfirmText(g: PaidGuide) {
  const t = tourOf(g.tour);
  if (g.lang === "ja")
    return {
      subject: `【予約確定】ガイドツアー ${g.date} ${t?.name.ja ?? ""}（${g.reqId}）`,
      body: `${g.name} 様

ガイドツアーのご予約が確定しました。お支払いありがとうございます。

■ ご予約内容
受付番号：${g.reqId}
ツアー：${t?.name.ja ?? g.tour}（${t?.time.ja ?? ""}）
日付：${g.date}
人数：${g.riders}名
お支払い：${yen(g.total)}（支払い済み）

■ 当日
当日の朝、集合場所と時間をメールでお知らせします。

■ キャンセル
${GUIDE_CANCEL_POLICY.ja}
キャンセルはこちら（規定どおりの返金がその場で行われます）：${g.cancelLink}
日付・人数などの変更はこのメールにご返信ください。

テキストのご返信は原則6時間以内です。当日のお急ぎはお電話ください（+81 90-3839-2354、WhatsApp通話可）。

Yakkun / Beyond Nakasendo
https://nakasendo-ebike.com`,
    };
  return {
    subject: `Booking confirmed: guided tour on ${g.date}, ${t?.name.en ?? ""} (${g.reqId})`,
    body: `Hi ${g.name},

Your guided tour is confirmed. Thank you for your payment.

BOOKING
Request no.: ${g.reqId}
Tour: ${t?.name.en ?? g.tour} (${t?.time.en ?? ""})
Date: ${g.date}
Riders: ${g.riders}
Paid: ${yen(g.total)}

ON THE DAY
On the morning of the tour we email you where and when to meet.

CANCELLATION
${GUIDE_CANCEL_POLICY.en}
To cancel (refunded by the policy above, right away): ${g.cancelLink}
To change the date or the number of riders, just reply to this email.

We usually reply to messages within 6 hours. Urgent on the day? Call us: +81 90-3839-2354 (WhatsApp calls OK).

Yakkun / Beyond Nakasendo
https://nakasendo-ebike.com`,
  };
}

/** 直近の送信失敗の理由（テスト環境の確定画面に出す。12/21 受入テストE04で「確認メールを送れませんでした」の原因を見るため） */
export let lastGuideMailError = "";
export async function sendGuideConfirmOnce(g: PaidGuide): Promise<"sent" | "already" | "off" | "failed"> {
  lastGuideMailError = "";
  if (g.alreadyMailed) return "already";
  const user = process.env.GMAIL_USER;
  const pass = process.env.GMAIL_APP_PASSWORD;
  const key = process.env.STRIPE_SECRET_KEY;
  if (!user || !pass || !key || !g.email) {
    lastGuideMailError = `off: user=${!!user} pass=${!!pass} key=${!!key} email=${!!g.email}`;
    return "off";
  }
  try {
    await stripe(`/payment_intents/${g.paymentIntent}`, key, { method: "POST", body: new URLSearchParams({ "metadata[confirm_mail]": "1", "metadata[email]": g.email }) });
    const t = guideConfirmText(g);
    await mailTransport(user, pass).sendMail({
      from: `"Beyond Nakasendo" <${user}>`,
      to: g.email,
      bcc: user,
      replyTo: user,
      subject: t.subject,
      text: t.body,
    });
    return "sent";
  } catch (e) {
    lastGuideMailError = `failed: ${String((e as Error)?.message ?? e).slice(0, 200)}`;
    await stripe(`/payment_intents/${g.paymentIntent}`, key, { method: "POST", body: new URLSearchParams({ "metadata[confirm_mail]": "" }) }).catch(() => null);
    return "failed";
  }
}
