/** Bags left over a whole trip (several days): earlier days of the same trip use up room too.
 *  Runs in the browser and on the server. */
import { addBooking, roomFor, type LbAvailability } from "../app/lb-availability";

export type LegDay = { date: string; nextDay: boolean };

/** Index of the first day that can't take `bags`, or -1 when every day fits. */
export function firstShortDay(av: LbAvailability, days: LegDay[], bags: number): number {
  const used: Record<string, number> = { ...av.used };
  for (let i = 0; i < days.length; i++) {
    const d = days[i];
    if (!d.date) continue;
    if (bags > roomFor({ ...av, used }, d.date, d.nextDay)) return i;
    addBooking(used, d.date, bags, d.nextDay);
  }
  return -1;
}

/** Most bags (up to `max`) that fit on every day of the trip. */
export function maxBagsForTrip(av: LbAvailability, days: LegDay[], max: number): number {
  for (let b = max; b >= 1; b--) if (firstShortDay(av, days, b) === -1) return b;
  return 0;
}
