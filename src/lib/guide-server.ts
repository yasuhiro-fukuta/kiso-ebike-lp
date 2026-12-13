/** Server only: guide tours — signed pay links, who already booked a day, Stripe search. */
import { createHmac, timingSafeEqual } from "node:crypto";
import { stripe, freeBikes } from "./ebike-stock";
import { dateProblem, type Lang } from "../app/ebike-booking";
import { tourOf } from "../app/guide-booking";
import type { GuideReq } from "./guide-request";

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
  const [taken, free] = await Promise.all([guideTakenDays(key), freeBikes(key, r.date)]);
  if (taken.has(r.date))
    return { ok: false, message: ja ? "この日はほかのツアーが入っています。別の日をお選びください。" : "We already have a tour that day. Please choose another date." };
  if (free.large + free.small < r.riders)
    return { ok: false, message: ja ? `この日はE-bikeが残り${free.large + free.small}台です。` : `Only ${free.large + free.small} e-bikes are free that day.` };
  return { ok: true, price: t.price(r.riders), list: t.list(r.riders) };
}
