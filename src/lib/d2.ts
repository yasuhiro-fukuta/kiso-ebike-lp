/** Server only: tell the new Dolphin (d2, Apps Script + spreadsheet) what happened to a booking.
 *  D2_URL = the web app /exec URL, D2_API_TOKEN = the shared word from its setup.
 *  Never blocks the guest: without settings, or on any error, it just returns false.
 *  The same event twice is fine (d2 keys bookings by source + ref). */
export type D2Event = {
  source: "SITE_EBIKE" | "SITE_GUIDE" | "SITE_LB" | "SITE_MEAL";
  kind: "requested" | "approved" | "declined" | "paid" | "cancel_requested" | "cancelled" | "refunded";
  ref: string;
  item: string;
  name?: string;
  email?: string;
  lang?: string;
  start_date?: string;
  end_date?: string;
  start_place?: string;
  end_place?: string;
  qty?: number;
  people?: number;
  large?: number;
  small?: number;
  amount?: number;
  list?: number;
  legs?: { date: string; from: string; to: string; nextDay?: boolean; amount?: number }[];
  payment?: { id: string; amount?: number; refunded?: number };
  note?: string;
  /** Pay-by time given with the payment link (ISO, +09:00). */
  pay_by?: string;
};

export async function sendD2(event: D2Event): Promise<boolean> {
  const url = process.env.D2_URL;
  const token = process.env.D2_API_TOKEN;
  if (!url || !token) return false;
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 8000);
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, op: "event", event }),
      redirect: "follow",
      signal: ctl.signal,
      cache: "no-store",
    });
    clearTimeout(timer);
    const j = (await res.json().catch(() => null)) as { ok?: boolean } | null;
    return !!j?.ok;
  } catch {
    return false;
  }
}
