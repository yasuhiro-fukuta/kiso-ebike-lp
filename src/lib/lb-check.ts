/** Server only: is this request bookable right now? Fresh closed days + bags left. */
import { quoteLb, type LbQuote } from "../app/lb-booking";
import { loadAvailability } from "../app/lb-capacity-server";
import { roomFor } from "../app/lb-availability";
import type { LbReq } from "./lb-request";

export type LbCheck =
  | { ok: true; q: Extract<LbQuote, { kind: "instant" }> }
  | { ok: false; message: string };

export async function checkReq(r: LbReq, key: string | undefined): Promise<LbCheck> {
  const ja = r.lang === "ja";
  const av = await loadAvailability(key);
  const q = quoteLb(
    {
      name: r.name,
      date: r.date,
      from: r.from,
      to: r.to,
      bags: r.bags,
      fromBooking: r.fromBooking ?? "",
      toBooking: r.toBooking ?? "",
      fromPlace: r.fromPlace ?? "",
      toPlace: r.toPlace ?? "",
    },
    r.lang,
    undefined,
    new Set(av.closed),
  );
  if (q.kind === "error") return { ok: false, message: q.message };
  if (q.kind !== "instant")
    return { ok: false, message: ja ? "この内容はお受けできません。メールでご相談ください。" : "We can't take this booking online. Please email us." };
  const left = roomFor(av, r.date, q.nextDay);
  if (r.bags > left)
    return {
      ok: false,
      message:
        left <= 0
          ? ja ? "この日は満室になりました。別の日をお選びください。" : "That day is now full. Please choose another date."
          : ja ? `この日は残り${left}個です。` : `Only ${left} bag spaces are left that day.`,
    };
  return { ok: true, q };
}
