/** E-bike bookings taken outside the online form (phone, old payment links, guided tours).
 *  They are subtracted from the fleet so the online form never double-books them.
 *  Add one line per booking: { date: "YYYY-MM-DD", large: n, small: n, note: "who" }.
 *  Guided tours use the guests' bikes too — add them here as well. */
export const EBIKE_HOLDS: { date: string; large: number; small: number; note?: string }[] = [];
