/** Server only: closed days and resource stock from the new Dolphin (d2, op=calendar, sheet M15_休業日 / M13_資源).
 *  The spreadsheet is the one place to set a day off or stop sales; the sites read it here.
 *  Cached for 2 minutes. Without D2 settings, or on any error, returns null and the sites fall back
 *  to the built-in CLOSED_DAYS (never blocks bookings because d2 is down). */
export type D2Calendar = {
  closed: { ALL: string[]; EBIKE: string[]; LUGGAGE: string[]; GUIDE: string[] };
  capacity: Record<string, number>;
  free: Record<string, Record<string, number>>;
  /** 車の在庫で取れない日（12/18 社長決定：車1台なら、ガイド下りの日は荷物運びを、荷物運びの日はガイド下りを選べない） */
  noCar?: { GUIDE: string[]; LUGGAGE: string[] };
};

let memo: { at: number; v: D2Calendar | null } | null = null;

/** except＝その予約自身の受付番号。承認・支払いの時に自分の仮押さえを数えないよう、キャッシュを使わずに聞く（12/20 受入テストE02） */
export async function d2Calendar(except?: string): Promise<D2Calendar | null> {
  if (!except && memo && Date.now() - memo.at < 120_000) return memo.v;
  const url = process.env.D2_URL;
  const token = process.env.D2_API_TOKEN;
  if (!url || !token) return null;
  let v: D2Calendar | null = null;
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 6000);
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, op: "calendar", days: 200, ...(except ? { except } : {}) }),
      redirect: "follow",
      signal: ctl.signal,
      cache: "no-store",
    });
    clearTimeout(timer);
    const j = (await res.json().catch(() => null)) as (D2Calendar & { ok?: boolean }) | null;
    if (j?.ok && j.closed) v = { closed: j.closed, capacity: j.capacity ?? {}, free: j.free ?? {}, noCar: j.noCar ?? { GUIDE: [], LUGGAGE: [] } };
  } catch {
    v = null;
  }
  if (!except) memo = { at: Date.now(), v };
  return v;
}

export type D2Kind = "EBIKE" | "LUGGAGE" | "GUIDE";

/** Days off for one service (everything closed + that service closed). */
export async function d2ClosedDays(kind: D2Kind): Promise<string[]> {
  const c = await d2Calendar();
  if (!c) return [];
  return [...new Set([...(c.closed.ALL ?? []), ...(c.closed[kind] ?? [])])].sort();
}

/** Days the company car is already taken by the other service (guide downhill ↔ luggage bus). */
export async function d2NoCarDays(kind: "GUIDE" | "LUGGAGE", except?: string): Promise<string[]> {
  const c = await d2Calendar(except);
  return [...(c?.noCar?.[kind] ?? [])].sort();
}

export const noCarMessage = (lang: "en" | "ja") =>
  lang === "ja" ? "この日は送迎の車が空いていません。別の日をお選びください。" : "Our support car is already booked that day. Please choose another date.";

export async function d2IsClosed(kind: D2Kind, date: string): Promise<boolean> {
  return (await d2ClosedDays(kind)).includes(date);
}

export const closedMessage = (lang: "en" | "ja") => (lang === "ja" ? "この日はお休みです。" : "We're closed on that day.");
