/** Server only: guide tours — signed pay links, who already booked a day, Stripe search. */
import { d2IsClosed, closedMessage, d2NoCarDays, noCarMessage } from "./d2-calendar";
import { createHmac, timingSafeEqual } from "node:crypto";
import { stripe, freeBikes } from "./ebike-stock";
import { dateProblem, type Lang } from "../app/ebike-booking";
import { tourOf, GUIDE_CANCEL_POLICY } from "../app/guide-booking";
import { payByText, type GuideReq } from "./guide-request";

export function signGuide(code: string): string | null {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return null;
  return createHmac("sha256", key).update(`guide-pay:${code}`).digest("hex").slice(0, 32);
}
export function guideSigOk(code: string, sig: string | undefined | null): boolean {
  const want = signGuide(code);
  if (!want || !sig || !/^[0-9a-f]{32}$/.test(sig)) return false;
  return timingSafeEqual(Buffer.from(want), Buffer.from(sig));
}
export function guidePayUrl(host: string, lang: Lang, code: string): string | null {
  const sig = signGuide(code);
  if (!sig) return null;
  const origin = host.includes("nakasendo-ebike.com") ? "https://nakasendo-ebike.com" : `https://${host}`;
  return `${origin}${lang === "ja" ? "/ja" : ""}/guided/pay?r=${code}&s=${sig}`;
}

/** Dates (YYYY-MM-DD) that already have a paid guided tour (one guide, one tour a day). */
export async function guideTakenDays(key: string): Promise<Set<string>> {
  const taken = new Set<string>();
  const q = "metadata['service']:'guide_tour' AND status:'succeeded'";
  let page: string | undefined;
  for (let i = 0; i < 10; i++) {
    const params = new URLSearchParams({ query: q, limit: "100" });
    params.append("expand[]", "data.latest_charge");
    if (page) params.set("page", page);
    const r = await stripe(`/payment_intents/search?${params}`, key);
    for (const pi of r.data ?? []) {
      const ch = pi.latest_charge;
      if (ch && typeof ch === "object" && ch.refunded) continue;
      if (pi.metadata?.cancelled === "1") continue;
      if (pi.metadata?.date) taken.add(pi.metadata.date);
    }
    if (!r.has_more) break;
    page = r.next_page;
  }
  return taken;
}

export async function guidePaid(key: string, reqId: string): Promise<boolean> {
  const q = new URLSearchParams({ query: `metadata['req_id']:'${reqId}' AND status:'succeeded'`, limit: "1" });
  const r = await stripe(`/payment_intents/search?${q}`, key);
  return Array.isArray(r.data) && r.data.length > 0;
}

/** Can we take this request right now? Date rules, one tour a day, enough e-bikes free. */
export async function checkGuide(r: GuideReq, key: string): Promise<{ ok: true; price: number; list: number | null } | { ok: false; message: string }> {
  const ja = r.lang === "ja";
  const t = tourOf(r.tour);
  if (!t) return { ok: false, message: ja ? "ツアーを選んでください。" : "Please choose a tour." };
  const p = dateProblem(r.date, r.lang);
  if (p) return { ok: false, message: p };
  if (await d2IsClosed("GUIDE", r.date)) return { ok: false, message: closedMessage(r.lang) };
  if (t.id === "downhill" && (await d2NoCarDays("GUIDE", r.id)).includes(r.date)) return { ok: false, message: noCarMessage(r.lang) };
  const [taken, free] = await Promise.all([guideTakenDays(key), freeBikes(key, r.date)]);
  if (taken.has(r.date))
    return { ok: false, message: ja ? "この日はほかのツアーが入っています。別の日をお選びください。" : "We already have a tour that day. Please choose another date." };
  if (free.large + free.small < r.riders)
    return { ok: false, message: ja ? `この日はE-bikeが残り${free.large + free.small}台です。` : `Only ${free.large + free.small} e-bikes are free that day.` };
  return { ok: true, price: t.price(r.riders), list: t.list(r.riders) };
}

/* ---------- Owner-only: change the request before accepting (date, tour, riders, name) ---------- */
function signAdmin(code: string): string | null {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return null;
  return createHmac("sha256", key).update(`guide-admin:${code}`).digest("hex").slice(0, 32);
}
export function adminSigOk(code: string, sig: string | undefined | null): boolean {
  const want = signAdmin(code);
  if (!want || !sig || !/^[0-9a-f]{32}$/.test(sig)) return false;
  return timingSafeEqual(Buffer.from(want), Buffer.from(sig));
}
/** Link that only goes to OUR inbox: opens the change page with the request filled in. */
export function guideAdjustUrl(host: string, code: string): string | null {
  const k = signAdmin(code);
  if (!k) return null;
  const origin = host.includes("nakasendo-ebike.com") ? "https://nakasendo-ebike.com" : `https://${host}`;
  return `${origin}/guided/adjust?r=${code}&k=${k}`;
}

/** Owner-only page with the accept / decline buttons (same key as the change page). */
export function guideDecideUrl(host: string, code: string): string | null {
  const k = signAdmin(code);
  if (!k) return null;
  const origin = host.includes("nakasendo-ebike.com") ? "https://nakasendo-ebike.com" : `https://${host}`;
  return `${origin}/guided/decide?r=${code}&k=${k}`;
}

/** The mail we send when we can't take the request. */
export function declineReply(r: GuideReq): { subject: string; text: string } {
  const t = tourOf(r.tour)!;
  const ja = r.lang === "ja";
  return ja
    ? {
        subject: `ガイドツアーのご依頼について（${r.id}）`,
        text: [
          `${r.name} 様`,
          "",
          "ガイドツアーのご依頼ありがとうございます。",
          `申し訳ありませんが、${r.date} の${t.name.ja}はお受けできません。`,
          "ほかの日をご希望でしたら、ページから改めてご依頼ください。",
          "https://nakasendo-ebike.com/ja/guided/book",
          "",
          "Yakkun / Beyond Nakasendo",
        ].join("\n"),
      }
    : {
        subject: `About your guided tour request (${r.id})`,
        text: [
          `Dear ${r.name},`,
          "",
          "Thank you for your guided tour request.",
          `We're sorry, but we can't take the ${t.name.en} on ${r.date}.`,
          "If another day works for you, please send a new request here:",
          "https://nakasendo-ebike.com/guided/book",
          "",
          "Yakkun / Beyond Nakasendo",
        ].join("\n"),
      };
}

/** The reply we paste to the guest when we accept (price is computed by the program). */
export function acceptReply(r: GuideReq, link: string, price: number): string {
  const t = tourOf(r.tour)!;
  const yenT = (n: number) => `¥${n.toLocaleString("en-US")}`;
  const ja = r.lang === "ja";
  const policy = GUIDE_CANCEL_POLICY[r.lang];
  return (ja
    ? [
        `${r.name} 様`,
        "",
        "ガイドツアーのご依頼ありがとうございます。",
        `${r.date} ${t.name.ja}、${r.riders}名でお受けできます。`,
        `下のページでお支払いいただくと、予約が確定します（${yenT(price)}）。`,
        link,
        ...(r.payBy ? [`お支払いの期限：${payByText(r.payBy, "ja")}。期限を過ぎるとこの枠は自動で外れます。`] : []),
        "",
        `キャンセル：${policy}`,
        "テキストの返信は原則6時間以内です。当日のお急ぎはお電話ください（+81 90-3839-2354、WhatsApp通話可）。",
        "",
        "Yakkun / Beyond Nakasendo",
      ]
    : [
        `Dear ${r.name},`,
        "",
        "Thank you for your guided tour request.",
        `We can take it: ${t.name.en}, ${r.date}, ${r.riders} rider${r.riders > 1 ? "s" : ""}.`,
        `Your booking is confirmed when you pay on this page (${yenT(price)}):`,
        link,
        ...(r.payBy ? [`Please pay ${payByText(r.payBy, "en")}. After that the slot is released automatically.`] : []),
        "",
        `Cancellation: ${policy}`,
        "We usually reply to messages within 6 hours. If anything is urgent on the day, please call us (+81 90-3839-2354, WhatsApp calls OK).",
        "",
        "Yakkun / Beyond Nakasendo",
      ]
  ).join("\n");
}
