/** Server only: the acceptance reply we paste to the guest, and the owner-only change link. */
import { createHmac, timingSafeEqual } from "node:crypto";
import { CANCEL_POLICY } from "../app/luggage-bus";
import { yenText, payByText, type LbReq } from "./lb-request";

type Q = { from: { label: string }; to: { label: string }; nextDay: boolean };

export function legLines(r: LbReq, qs: Q[], lang: "ja" | "en"): string[] {
  const multi = r.legs.length > 1;
  return qs.map((q, i) => {
    const l = r.legs[i];
    const from = `${q.from.label}${l.fromPlace ? `（${l.fromPlace}）` : ""}`;
    const to = `${q.to.label}${l.toPlace ? `（${l.toPlace}）` : ""}`;
    return lang === "ja"
      ? `${multi ? `${i + 1}日目 ` : ""}${l.date} ${from} → ${to}${q.nextDay ? "（翌日のお届け）" : ""}`
      : `${multi ? `Day ${i + 1}: ` : ""}${l.date} ${from} → ${to}${q.nextDay ? " (delivered the next day)" : ""}`;
  });
}

export function acceptReplyLb(r: LbReq, qs: Q[], total: number, link: string): string {
  const ja = r.lang === "ja";
  return (ja
    ? [
        `${r.name} 様`,
        "",
        "ラゲッジバス中山道へのご予約依頼ありがとうございます。",
        `荷物${r.bags}個、次の内容でお受けできます。`,
        ...legLines(r, qs, "ja"),
        `下のページでお支払いいただくと、予約が確定します（${yenText(total)}）。`,
        link,
        ...(r.payBy ? [`お支払いの期限：${payByText(r.payBy, "ja")}。期限を過ぎるとこの枠は自動で外れます。`] : []),
        "",
        `キャンセル：${CANCEL_POLICY.ja}`,
        "テキストの返信は原則6時間以内です。当日のお急ぎはお電話ください（+81 90-3839-2354、WhatsApp通話可）。",
        "",
        "Yakkun / Luggage Bus Nakasendo",
      ]
    : [
        `Dear ${r.name},`,
        "",
        "Thank you for your booking request with Luggage Bus Nakasendo.",
        `We can take ${r.bags} bag${r.bags > 1 ? "s" : ""} as below:`,
        ...legLines(r, qs, "en"),
        `Your booking is confirmed when you pay on this page (${yenText(total)}):`,
        link,
        ...(r.payBy ? [`Please pay ${payByText(r.payBy, "en")}. After that the space is released automatically.`] : []),
        "",
        `Cancellation: ${CANCEL_POLICY.en}`,
        "We usually reply to messages within 6 hours. If anything is urgent on the day, please call us (+81 90-3839-2354, WhatsApp calls OK).",
        "",
        "Yakkun / Luggage Bus Nakasendo",
      ]
  ).join("\n");
}

function signAdmin(code: string): string | null {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return null;
  return createHmac("sha256", key).update(`lb-admin:${code}`).digest("hex").slice(0, 32);
}
export function lbAdminOk(code: string, sig: string | undefined | null): boolean {
  const want = signAdmin(code);
  if (!want || !sig || !/^[0-9a-f]{32}$/.test(sig)) return false;
  return timingSafeEqual(Buffer.from(want), Buffer.from(sig));
}
/** Owner-only page to change the request before accepting (only in our 【受諾用】 mail). */
export function lbAdjustUrl(host: string, code: string): string | null {
  const k = signAdmin(code);
  if (!k) return null;
  const onLb = host.includes("luggagebusnakasendo.com");
  const origin = onLb ? "https://luggagebusnakasendo.com" : `https://${host}`;
  return `${origin}${onLb ? "" : "/lb"}/adjust?r=${code}&k=${k}`;
}
/** Origin + base path of the LB site for links in mails. */
export function lbSite(host: string): string {
  const onLb = host.includes("luggagebusnakasendo.com");
  return onLb ? "https://luggagebusnakasendo.com" : `https://${host}/lb`;
}

/** Owner-only page with the accept / decline buttons (same key as the change page). */
export function lbDecideUrl(host: string, code: string): string | null {
  const k = signAdmin(code);
  if (!k) return null;
  const onLb = host.includes("luggagebusnakasendo.com");
  const origin = onLb ? "https://luggagebusnakasendo.com" : `https://${host}`;
  return `${origin}${onLb ? "" : "/lb"}/decide?r=${code}&k=${k}`;
}

/** The mail we send when we can't take the request. */
export function declineReplyLb(r: LbReq, site: string): { subject: string; text: string } {
  const ja = r.lang === "ja";
  const days = r.legs.map((l) => l.date).join(", ");
  return ja
    ? {
        subject: `ラゲッジバス中山道のご予約依頼について（${r.id}）`,
        text: [`${r.name} 様`, "", "ご予約依頼ありがとうございます。", `申し訳ありませんが、${days} はお受けできません。`, "ほかの日をご希望でしたら、ページから改めてご依頼ください。", `${site}/ja/book`, "", "Yakkun / Luggage Bus Nakasendo"].join("\n"),
      }
    : {
        subject: `About your Luggage Bus Nakasendo request (${r.id})`,
        text: [`Dear ${r.name},`, "", "Thank you for your booking request.", `We're sorry, but we can't take ${days}.`, "If other dates work for you, please send a new request here:", `${site}/book`, "", "Yakkun / Luggage Bus Nakasendo"].join("\n"),
      };
}
