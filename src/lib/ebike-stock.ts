/** Server-only: how many e-bikes are still free on a date.
 *  Counts paid (succeeded, not fully refunded) Stripe payments tagged service=ebike_rental,
 *  plus open Checkout Sessions created in the last 30 minutes (so two people paying at the
 *  same time can't both take the last bike), plus manual holds in ebike-holds.ts. */
import { FLEET, type Size } from "../app/ebike-booking";
import { EBIKE_HOLDS } from "../app/ebike-holds";

const STRIPE = "https://api.stripe.com/v1";

export async function stripe(path: string, key: string, init?: { method?: string; body?: URLSearchParams }) {
  const res = await fetch(`${STRIPE}${path}`, {
    method: init?.method ?? "GET",
    headers: {
      Authorization: `Bearer ${key}`,
      ...(init?.body ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
    },
    body: init?.body,
    cache: "no-store",
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json?.error?.message ?? `Stripe ${res.status}`);
  return json;
}

type Used = Record<Size, number>;

async function paidUsed(key: string, date: string): Promise<Used> {
  const used: Used = { large: 0, small: 0 };
  const q = `metadata['service']:'ebike_rental' AND metadata['date']:'${date}' AND status:'succeeded'`;
  let page: string | undefined;
  for (let i = 0; i < 10; i++) {
    const params = new URLSearchParams({ query: q, limit: "100" });
    params.append("expand[]", "data.latest_charge");
    if (page) params.set("page", page);
    const r = await stripe(`/payment_intents/search?${params}`, key);
    for (const pi of r.data ?? []) {
      const ch = pi.latest_charge;
      if (ch && typeof ch === "object" && ch.refunded) continue; // fully refunded = cancelled
      if (pi.metadata?.cancelled === "1") continue;
      used.large += Number(pi.metadata?.large ?? 0) || 0;
      used.small += Number(pi.metadata?.small ?? 0) || 0;
    }
    if (!r.has_more) break;
    page = r.next_page;
  }
  return used;
}

async function pendingUsed(key: string, date: string): Promise<Used> {
  const used: Used = { large: 0, small: 0 };
  const since = Math.floor(Date.now() / 1000) - 31 * 60;
  const params = new URLSearchParams({ status: "open", limit: "100", "created[gte]": String(since) });
  const r = await stripe(`/checkout/sessions?${params}`, key);
  for (const s of r.data ?? []) {
    if (s.metadata?.service !== "ebike_rental" || s.metadata?.date !== date) continue;
    used.large += Number(s.metadata?.large ?? 0) || 0;
    used.small += Number(s.metadata?.small ?? 0) || 0;
  }
  return used;
}

/** Bikes still free on the date, per size. Throws if Stripe can't be read. */
export async function freeBikes(key: string, date: string): Promise<Used> {
  const [paid, pending] = await Promise.all([paidUsed(key, date), pendingUsed(key, date)]);
  const held: Used = { large: 0, small: 0 };
  for (const h of EBIKE_HOLDS) if (h.date === date) { held.large += h.large; held.small += h.small; }
  return {
    large: Math.max(0, FLEET.large - paid.large - pending.large - held.large),
    small: Math.max(0, FLEET.small - paid.small - pending.small - held.small),
  };
}
