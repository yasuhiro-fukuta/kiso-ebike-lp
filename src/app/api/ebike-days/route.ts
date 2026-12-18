/** GET /api/ebike-days?lang= → { closed: [...], full: [...] } for the next 180 days (the calendar greys them out).
 *  closed = Mondays, set days off (site + new Dolphin M15_休業日), same day / after 23:00 for tomorrow. full = no bike left. */
import { NextResponse, type NextRequest } from "next/server";
import { dateProblem, jstNow } from "../../ebike-booking";
import { fullDays } from "../../../lib/ebike-stock";
import { d2ClosedDays } from "../../../lib/d2-calendar";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const lang = req.nextUrl.searchParams.get("lang") === "ja" ? "ja" : "en";
  const kind = req.nextUrl.searchParams.get("k") === "guide" ? "GUIDE" : "EBIKE";
  const t = jstNow();
  const from = t.tomorrow;
  const days: string[] = [];
  for (let i = 0; i < 181; i++) days.push(new Date(Date.parse(`${from}T00:00:00Z`) + i * 86400000).toISOString().slice(0, 10));
  const to = days[days.length - 1];
  const d2 = new Set(await d2ClosedDays(kind));
  const closed = days.filter((d) => dateProblem(d, lang) || d2.has(d));
  const key = process.env.STRIPE_SECRET_KEY;
  let full: string[] = [];
  if (key) full = await fullDays(key, from, to).catch(() => []);
  return NextResponse.json({ from, to, closed, full }, { headers: { "Cache-Control": "no-store" } });
}
