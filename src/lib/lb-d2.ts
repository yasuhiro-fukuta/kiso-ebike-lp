/** Server only: luggage-bus request → d2 event (one leg per day, labels as the guest sees them). */
import type { D2Event } from "./d2";
import type { LbReq } from "./lb-request";

type Q = { from: { label: string }; to: { label: string }; nextDay: boolean; total: number };

export function lbEvent(kind: D2Event["kind"], r: LbReq, qs: Q[], total: number, list: number): D2Event {
  return {
    source: "SITE_LB",
    kind,
    ref: r.id,
    item: "LUGGAGE",
    name: r.name,
    email: r.email,
    lang: r.lang,
    qty: r.bags,
    amount: total,
    list,
    legs: r.legs.map((l, i) => ({ date: l.date, from: qs[i]?.from.label ?? l.from, to: qs[i]?.to.label ?? l.to, nextDay: qs[i]?.nextDay, amount: qs[i]?.total })),
    note: r.legs.flatMap((l, i) => [l.fromBooking && `${i + 1}日目 出発の宿の予約名：${l.fromBooking}`, l.toBooking && `${i + 1}日目 届け先の宿の予約名：${l.toBooking}`]).filter(Boolean).join(" / ") || undefined,
  };
}
