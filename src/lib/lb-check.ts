/** Server only: is this request bookable right now? Fresh closed days + bags left, every day. */
import { quoteLb, type LbQuote } from "../app/lb-booking";
import { loadAvailability } from "../app/lb-capacity-server";
import type { LbReq } from "./lb-request";
import { firstShortDay } from "./lb-legs";

type Q = Extract<LbQuote, { kind: "instant" }>;
export type LbCheck = { ok: true; qs: Q[]; total: number; list: number } | { ok: false; message: string };

export async function checkReq(r: LbReq, key: string | undefined): Promise<LbCheck> {
  const ja = r.lang === "ja";
  const multi = r.legs.length > 1;
  const day = (i: number) => (multi ? (ja ? `${i + 1}日目：` : `Day ${i + 1}: `) : "");
  const av = await loadAvailability(key);
  const qs: Q[] = [];
  for (let i = 0; i < r.legs.length; i++) {
    const l = r.legs[i];
    const q = quoteLb(
      { name: r.name, date: l.date, from: l.from, to: l.to, bags: r.bags, fromBooking: l.fromBooking ?? "", toBooking: l.toBooking ?? "", fromPlace: l.fromPlace ?? "", toPlace: l.toPlace ?? "" },
      r.lang,
      undefined,
      new Set(av.closed),
    );
    if (q.kind === "error") return { ok: false, message: day(i) + q.message };
    if (q.kind !== "instant")
      return { ok: false, message: day(i) + (ja ? "この区間・日はお受けできません。メールでご相談ください。" : "We can't take this day online. Please email us.") };
    qs.push(q);
  }
  const short = firstShortDay(av, r.legs.map((l, i) => ({ date: l.date, nextDay: qs[i].nextDay })), r.bags);
  if (short >= 0)
    return { ok: false, message: day(short) + (ja ? "この日は満室か、残りが足りません。別の日をお選びください。" : "That day is full or doesn't have room for your bags.") };
  return { ok: true, qs, total: qs.reduce((x, q) => x + q.total, 0), list: qs.reduce((x, q) => x + q.list, 0) };
}
