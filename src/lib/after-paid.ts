/** Server only: what happens once a booking is paid — the confirmation email (once) and the "paid" note to d2.
 *  Called from the "booked" pages AND from the sweep (/api/confirm-sweep), so a guest who paid but never
 *  came back to the booked page still gets the email, and d2 still learns about the payment. Safe to repeat:
 *  the email is sent once (PaymentIntent metadata confirm_mail=1) and d2 keys bookings by source + ref. */
import { sendD2 } from "./d2";
import { loadPaidBooking, sendConfirmOnce } from "./ebike-confirm";
import { loadPaidLb, sendLbConfirmOnce } from "./lb-confirm";
import { loadPaidGuide, sendGuideConfirmOnce } from "./guide-confirm";

type Mail = "sent" | "already" | "off" | "failed";

export async function afterPaidEbike(sessionId: string | undefined, origin: string) {
  const b = await loadPaidBooking(sessionId, origin).catch(() => null);
  if (!b) return { b: null, mail: "off" as Mail };
  const mail = await sendConfirmOnce(b);
  await sendD2({ source: "SITE_EBIKE", kind: "paid", ref: b.paymentIntent, item: "EBIKE", name: b.name, email: b.email, lang: b.lang, start_date: b.date, end_date: b.date, start_place: b.start, end_place: b.finish, qty: b.large + b.small, large: b.large, small: b.small, amount: b.total, payment: { id: b.paymentIntent, amount: b.total } });
  return { b, mail };
}

export async function afterPaidLb(sessionId: string | undefined, host: string) {
  const b = await loadPaidLb(sessionId, host).catch(() => null);
  if (!b) return { b: null, mail: "off" as Mail };
  const mail = await sendLbConfirmOnce(b);
  await sendD2({ source: "SITE_LB", kind: "paid", ref: b.reqId, item: "LUGGAGE", name: b.name, email: b.email, lang: b.lang, qty: b.bags, amount: b.total, legs: b.legs.map((l) => ({ date: l.date, from: l.from, to: l.to, nextDay: l.nextDay })), payment: { id: b.paymentIntent, amount: b.total } });
  return { b, mail };
}

export async function afterPaidGuide(sessionId: string | undefined, host: string) {
  const g = await loadPaidGuide(sessionId, host).catch(() => null);
  if (!g) return { g: null, mail: "off" as Mail };
  const mail = await sendGuideConfirmOnce(g);
  await sendD2({ source: "SITE_GUIDE", kind: "paid", ref: g.reqId, item: g.tour === "morning" ? "GUIDE_MORNING" : "GUIDE_DOWNHILL", name: g.name, email: g.email, lang: g.lang, start_date: g.date, people: g.riders, amount: g.total, payment: { id: g.paymentIntent, amount: g.total } });
  return { g, mail };
}
