/** Server only: signs the pay link we send when we accept a request.
 *  Keyed by STRIPE_SECRET_KEY (same idea as the e-bike cancel link), so no extra secret is needed. */
import { createHmac, timingSafeEqual } from "node:crypto";
import { stripeBase } from "./stripe-base";

export function signReq(code: string): string | null {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return null;
  return createHmac("sha256", key).update(`lb-pay:${code}`).digest("hex").slice(0, 32);
}

export function reqSigOk(code: string, sig: string | undefined | null): boolean {
  const want = signReq(code);
  if (!want || !sig || !/^[0-9a-f]{32}$/.test(sig)) return false;
  return timingSafeEqual(Buffer.from(want), Buffer.from(sig));
}

/** Where the guest pays: the LB domain in production, /lb on previews. */
export function payUrl(host: string, lang: "en" | "ja", code: string): string | null {
  const sig = signReq(code);
  if (!sig) return null;
  const onLb = host.includes("luggagebusnakasendo.com");
  const origin = onLb ? "https://luggagebusnakasendo.com" : `https://${host}`;
  const base = onLb ? "" : "/lb";
  return `${origin}${base}${lang === "ja" ? "/ja" : ""}/pay?r=${code}&s=${sig}`;
}

/** Has this request already been paid? (Stripe search on the PaymentIntent metadata.) */
export async function alreadyPaid(key: string, reqId: string): Promise<boolean> {
  const q = new URLSearchParams({ query: `metadata['req_id']:'${reqId}' AND status:'succeeded'`, limit: "1" });
  const res = await fetch(`${stripeBase()}/payment_intents/search?${q}`, {
    headers: { Authorization: `Bearer ${key}` },
    cache: "no-store",
  });
  if (!res.ok) return false;
  const j = await res.json();
  return Array.isArray(j.data) && j.data.length > 0;
}
