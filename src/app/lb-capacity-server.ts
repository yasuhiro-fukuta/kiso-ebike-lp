/** Server only: read what is booked and which days are off.
 *  - Paid bookings: Stripe PaymentIntents with metadata service=luggage_bus
 *    (refunded ones don't count).
 *  - 「休業日」「手入力予約」: the LBN運行管理 Google Sheet, read as CSV
 *    (the sheet is shared "anyone with the link can view"; no names in it).
 *  If the sheet can't be read, only closed-days.ts is used and manual bookings
 *  count as 0 — the checkout still checks Stripe, so we never double-book a
 *  paid day. */
import { CLOSED_DAYS } from "./closed-days";
import { d2ClosedDays, d2NoCarDays } from "../lib/d2-calendar";
import { stripeBase } from "../lib/stripe-base";
import { addBooking, normIso, type LbAvailability } from "./lb-availability";

/** 2026-12-01 作成「LBN運行管理（休業日・手入力予約）」(ravnicaguild@gmail.com). */
export const LB_SHEET_ID = process.env.LB_SHEET_ID || "1_-h6tOOu9UID8UketzyzjZTpqsbT7rvK2TWj20lBz9Q";

/** Minimal CSV reader (quotes, commas, newlines in quotes). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

async function sheetCsv(tab: string): Promise<string[][] | null> {
  try {
    const url = `https://docs.google.com/spreadsheets/d/${LB_SHEET_ID}/gviz/tq?tqx=out:csv&headers=1&sheet=${encodeURIComponent(tab)}`;
    const res = await fetch(url, { cache: "no-store", redirect: "follow" });
    if (!res.ok) return null;
    const text = await res.text();
    if (text.trimStart().startsWith("<")) return null; // a sign-in page: not shared
    return parseCsv(text).slice(1);
  } catch {
    return null;
  }
}

/** Rows of 「休業日」: A=date. */
export function closedFromRows(rows: string[][]): string[] {
  return rows.map((r) => normIso(r[0] ?? "")).filter((x): x is string => !!x);
}

/** Rows of 「手入力予約」: A=date, B=bags, C=next-day (○ / yes / 1). */
export function manualFromRows(rows: string[][], used: Record<string, number>) {
  for (const r of rows) {
    const iso = normIso(r[0] ?? "");
    const bags = Math.floor(Number(String(r[1] ?? "").replace(/[^\d.]/g, "")));
    const nd = /^(○|〇|◯|o|yes|y|1|true|翌日)/i.test(String(r[2] ?? "").trim());
    if (iso && bags > 0) addBooking(used, iso, bags, nd);
  }
}

type Stripe = (path: string) => Promise<{ data?: unknown[]; has_more?: boolean; next_page?: string }>;

type PI = {
  metadata?: Record<string, string>;
  amount?: number;
  amount_received?: number;
  latest_charge?: { amount_refunded?: number; refunded?: boolean } | string | null;
};

/** Paid Luggage Bus bookings, minus fully refunded ones. */
export async function stripeUsed(stripe: Stripe, used: Record<string, number>) {
  // Expanding the charge needs "Charges: read" on the restricted key. Without
  // it, count every succeeded payment (refunds are then not subtracted).
  const tmp: Record<string, number> = {};
  try {
    await stripeUsedOnce(stripe, tmp, true);
  } catch {
    for (const k of Object.keys(tmp)) delete tmp[k];
    await stripeUsedOnce(stripe, tmp, false);
  }
  for (const [k, n] of Object.entries(tmp)) used[k] = (used[k] ?? 0) + n;
}

async function stripeUsedOnce(stripe: Stripe, used: Record<string, number>, expand: boolean) {
  const q = "metadata['service']:'luggage_bus' AND status:'succeeded'";
  let page: string | undefined;
  for (let i = 0; i < 20; i++) {
    const params = new URLSearchParams({ query: q, limit: "100" });
    if (expand) params.append("expand[]", "data.latest_charge");
    if (page) params.set("page", page);
    const r = await stripe(`/payment_intents/search?${params}`);
    for (const raw of r.data ?? []) {
      const pi = raw as PI;
      const ch = typeof pi.latest_charge === "object" && pi.latest_charge ? pi.latest_charge : null;
      if (ch && (ch.refunded || (ch.amount_refunded ?? 0) >= (pi.amount_received ?? pi.amount ?? Infinity))) continue;
      const m = pi.metadata ?? {};
      if (m.cancelled === "1") continue; // キャンセルページで取り消した（返金なしでも枠は空ける）
      if (m.legs) {
        // 2026-12-13: 何日分も1回で払う予約。「日付|個数|翌日届け」を ; でつないだもの。
        for (const part of m.legs.split(";")) {
          const [d, b, nd] = part.split("|");
          addBooking(used, d ?? "", Number(b ?? 0) || 0, nd === "1");
        }
      } else addBooking(used, m.date ?? "", Number(m.bags ?? 0) || 0, m.delivery === "next_day");
    }
    if (!r.has_more) break;
    page = r.next_page;
  }
}

export function stripeGetter(key: string): Stripe {
  return async (path: string) => {
    const res = await fetch(`${stripeBase()}${path}`, {
      headers: { Authorization: `Bearer ${key}` },
      cache: "no-store",
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json?.error?.message ?? `Stripe ${res.status}`);
    return json;
  };
}

/** Everything the calendar and the checkout need. Stripe errors are thrown
 *  (the checkout must not sell a seat it can't count). */
export async function loadAvailability(key: string | undefined): Promise<LbAvailability> {
  const used: Record<string, number> = {};
  const [closedRows, manualRows, d2Closed, noCar] = await Promise.all([sheetCsv("休業日"), sheetCsv("手入力予約"), d2ClosedDays("LUGGAGE"), d2NoCarDays("LUGGAGE")]);
  const closed = new Set<string>(CLOSED_DAYS);
  for (const d of d2Closed) closed.add(d); // 新ドルフィン M15_休業日
  for (const d of noCar) closed.add(d); // 車1台でガイド下りが入っている日（12/18 社長決定）
  if (closedRows) for (const d of closedFromRows(closedRows)) closed.add(d);
  if (manualRows) manualFromRows(manualRows, used);
  if (key) await stripeUsed(stripeGetter(key), used);
  return { closed: [...closed].sort(), used };
}
