/** Server-only: how many e-bikes are still free on a date.
 *  Counts paid (succeeded, not fully refunded) Stripe payments tagged service=ebike_rental,
 *  plus open Checkout Sessions created in the last 30 minutes (so two people paying at the
 *  same time can't both take the last bike), plus manual holds in ebike-holds.ts. */
import { FLEET, type Size } from "../app/ebike-booking";
import { stripeBase } from "./stripe-base";
import { EBIKE_HOLDS } from "../app/ebike-holds";

const STRIPE = stripeBase();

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

/** Bikes a guided tour uses that day (paid, plus checkouts open in the last 31 minutes).
 *  2026-12-13: guided tours ride the same fleet, so rentals must see them too. */
async function guideBikes(key: string, date: string): Promise<number> {
  let n = 0;
  const q = `metadata['service']:'guide_tour' AND metadata['date']:'${date}' AND status:'succeeded'`;
  const params = new URLSearchParams({ query: q, limit: "100" });
  params.append("expand[]", "data.latest_charge");
  const r = await stripe(`/payment_intents/search?${params}`, key);
  for (const pi of r.data ?? []) {
    const ch = pi.latest_charge;
    if (ch && typeof ch === "object" && ch.refunded) continue;
    if (pi.metadata?.cancelled === "1") continue;
    n += Number(pi.metadata?.bikes ?? 0) || 0;
  }
  const since = Math.floor(Date.now() / 1000) - 31 * 60;
  const s = await stripe(`/checkout/sessions?${new URLSearchParams({ status: "open", limit: "100", "created[gte]": String(since) })}`, key);
  for (const x of s.data ?? []) if (x.metadata?.service === "guide_tour" && x.metadata?.date === date) n += Number(x.metadata?.bikes ?? 0) || 0;
  return n;
}

/** Bikes still free on the date, per size. Throws if Stripe can't be read. */
export async function freeBikes(key: string, date: string): Promise<Used> {
  const [paid, pending, guide] = await Promise.all([paidUsed(key, date), pendingUsed(key, date), guideBikes(key, date)]);
  const held: Used = { large: 0, small: 0 };
  for (const h of EBIKE_HOLDS) if (h.date === date) { held.large += h.large; held.small += h.small; }
  let large = FLEET.large - paid.large - pending.large - held.large;
  let small = FLEET.small - paid.small - pending.small - held.small;
  // Guided riders take the big bikes first, then the small ones.
  const fromLarge = Math.min(Math.max(0, large), guide);
  large -= fromLarge;
  small -= guide - fromLarge;
  return { large: Math.max(0, large), small: Math.max(0, small) };
}

/** Bikes still free per day in [from, to] (paid rentals, paid guide tours, manual holds; open checkouts are not counted).
 *  Only days with something booked are returned. One Stripe search per service, not one per day.
 *  Used by the calendar (full days) and by the new Dolphin's hourly stock comparison. */
export async function freeByDay(key: string, from: string, to: string): Promise<Record<string, Used>> {
  const rent: Record<string, Used> = {};
  const guide: Record<string, number> = {};
  const inRange = (d: string | undefined): d is string => !!d && d >= from && d <= to;
  for (const svc of ["ebike_rental", "guide_tour"]) {
    let page: string | undefined;
    for (let i = 0; i < 10; i++) {
      const params = new URLSearchParams({ query: `metadata['service']:'${svc}' AND status:'succeeded'`, limit: "100" });
      params.append("expand[]", "data.latest_charge");
      if (page) params.set("page", page);
      const r = await stripe(`/payment_intents/search?${params}`, key);
      for (const pi of r.data ?? []) {
        const ch = pi.latest_charge;
        if (ch && typeof ch === "object" && ch.refunded) continue;
        if (pi.metadata?.cancelled === "1") continue;
        const d = pi.metadata?.date;
        if (!inRange(d)) continue;
        if (svc === "guide_tour") guide[d] = (guide[d] ?? 0) + (Number(pi.metadata?.bikes ?? 0) || 0);
        else {
          const u = (rent[d] ??= { large: 0, small: 0 });
          u.large += Number(pi.metadata?.large ?? 0) || 0;
          u.small += Number(pi.metadata?.small ?? 0) || 0;
        }
      }
      if (!r.has_more) break;
      page = r.next_page;
    }
  }
  for (const h of EBIKE_HOLDS) {
    if (!inRange(h.date)) continue;
    const u = (rent[h.date] ??= { large: 0, small: 0 });
    u.large += h.large;
    u.small += h.small;
  }
  const out: Record<string, Used> = {};
  for (const d of new Set([...Object.keys(rent), ...Object.keys(guide)])) {
    const u = rent[d] ?? { large: 0, small: 0 };
    let large = FLEET.large - u.large;
    let small = FLEET.small - u.small;
    const g = guide[d] ?? 0;
    const fromLarge = Math.min(Math.max(0, large), g); // same rule as freeBikes: guides take big bikes first
    large -= fromLarge;
    small -= g - fromLarge;
    out[d] = { large, small };
  }
  return out;
}

/** Days in [from, to] with no bike left at all (for the calendar: grey, can't be picked). */
export async function fullDays(key: string, from: string, to: string): Promise<string[]> {
  const f = await freeByDay(key, from, to);
  return Object.keys(f).filter((d) => f[d].large <= 0 && f[d].small <= 0).sort();
}
