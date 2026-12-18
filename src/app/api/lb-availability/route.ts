/** Luggage Bus: days off and bags booked per day, for the calendar and the
 *  booking box. Only dates and counts — no names. Cached for about a minute. */
import { NextResponse } from "next/server";
import { loadAvailability } from "../../lb-capacity-server";
import type { LbAvailability } from "../../lb-availability";

let cache: { at: number; data: LbAvailability } | null = null;
const TTL = 60 * 1000;

export const dynamic = "force-dynamic";

export async function GET() {
  if (cache && Date.now() - cache.at < TTL) return NextResponse.json(cache.data);
  try {
    const data = await loadAvailability(process.env.STRIPE_SECRET_KEY);
    cache = { at: Date.now(), data };
    return NextResponse.json(data, { headers: { "Cache-Control": "public, max-age=30" } });
  } catch {
    // Stripe unreachable: show the days off we know; the checkout still checks.
    try {
      const data = await loadAvailability(undefined);
      return NextResponse.json({ ...data, partial: true });
    } catch {
      return NextResponse.json({ closed: [], used: {}, partial: true });
    }
  }
}
