/** Luggage Bus: days and room (2026-12-01 社長).
 *  - A day is "closed" on Mondays, outside the season, or on an extra closing
 *    day (closed-days.ts + the 「休業日」 tab of the LBN運行管理 sheet).
 *  - A day is "full" when DAY_CAPACITY bags (all runs together) are booked:
 *    Stripe-paid bookings + the 「手入力予約」 tab (phone, WhatsApp, cash).
 *  - Next-day deliveries take room on the drop-off day and the day after.
 *  Shared by the browser (calendar, date picker, bag count) and the server
 *  (checkout API). No "use client" here on purpose. */
import { DAY_CAPACITY, inSeason } from "./luggage-bus";

export type LbAvailability = {
  /** Extra closing days (YYYY-MM-DD). Mondays and the season are not listed. */
  closed: string[];
  /** Bags already booked per day (YYYY-MM-DD → bags). */
  used: Record<string, number>;
};

export const EMPTY_AVAILABILITY: LbAvailability = { closed: [], used: {} };

export type DayStatus = "closed" | "full" | "open";

const isMonday = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay() === 1;

export const nextDayIso = (iso: string) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

/** Is the bus off that day (Monday, out of season, extra closing day)? */
export function isClosedDay(av: LbAvailability, iso: string) {
  return !inSeason(iso) || isMonday(iso) || av.closed.includes(iso);
}

/** Bags still free on one day (never below 0). */
export function roomOnDay(av: LbAvailability, iso: string) {
  return Math.max(0, DAY_CAPACITY - (av.used[iso] ?? 0));
}

/** How the calendar shows a day. */
export function dayStatus(av: LbAvailability, iso: string): DayStatus {
  if (isClosedDay(av, iso)) return "closed";
  return roomOnDay(av, iso) <= 0 ? "full" : "open";
}

/** Bags a booking can still take on `iso` (next-day delivery: also the day after). */
export function roomFor(av: LbAvailability, iso: string, nextDay: boolean) {
  const a = roomOnDay(av, iso);
  return nextDay ? Math.min(a, roomOnDay(av, nextDayIso(iso))) : a;
}

/** Add one booking to a used-bags map (both days for a next-day delivery). */
export function addBooking(used: Record<string, number>, iso: string, bags: number, nextDay: boolean) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso) || !(bags > 0)) return;
  used[iso] = (used[iso] ?? 0) + bags;
  if (nextDay) {
    const d2 = nextDayIso(iso);
    used[d2] = (used[d2] ?? 0) + bags;
  }
}

/** "2027/3/5", "2027-03-05", "2027年3月5日" → "2027-03-05" (or null). */
export function normIso(s: string): string | null {
  const m = String(s ?? "").trim().match(/^(\d{4})\D+(\d{1,2})\D+(\d{1,2})/);
  if (!m) return null;
  return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
}
