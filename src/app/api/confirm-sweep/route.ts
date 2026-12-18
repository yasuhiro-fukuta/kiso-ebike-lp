/** POST /api/confirm-sweep { token }  — the new Dolphin (d2) calls this every hour.
 *  Finds paid Checkout sessions from the last 3 days and makes sure each one got its confirmation email
 *  and was reported to d2 — even if the guest closed the tab after paying and never saw the booked page.
 *  Auth: token = D2_API_TOKEN (same shared word d2 already uses), or Authorization: Bearer CRON_SECRET. */
import { NextResponse, type NextRequest } from "next/server";
import { stripe } from "../../../lib/ebike-stock";
import { afterPaidEbike, afterPaidGuide, afterPaidLb } from "../../../lib/after-paid";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function allowed(req: NextRequest, body: { token?: string }) {
  const d2 = process.env.D2_API_TOKEN;
  const cron = process.env.CRON_SECRET;
  if (d2 && body.token === d2) return true;
  if (cron && req.headers.get("authorization") === `Bearer ${cron}`) return true;
  return false;
}

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { token?: string };
  if (!allowed(req, body)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return NextResponse.json({ error: "unavailable" }, { status: 503 });
  const host = (req.headers.get("host") ?? "nakasendo-ebike.com").toLowerCase();
  const lbHost = host.includes("nakasendo-ebike.com") ? "luggagebusnakasendo.com" : host;
  const since = Math.floor(Date.now() / 1000) - 3 * 86400;
  const out = { checked: 0, sent: 0, already: 0, failed: 0, off: 0 };
  let after: string | undefined;
  for (let page = 0; page < 10; page++) {
    const q = new URLSearchParams({ status: "complete", limit: "100", "created[gte]": String(since) });
    if (after) q.set("starting_after", after);
    const r = await stripe(`/checkout/sessions?${q}`, key);
    const list = (r.data ?? []) as { id: string; payment_status?: string; metadata?: Record<string, string> }[];
    for (const s of list) {
      if (s.payment_status !== "paid") continue;
      const svc = s.metadata?.service;
      let mail: string | null = null;
      if (svc === "ebike_rental") mail = (await afterPaidEbike(s.id, `https://${host}`)).mail;
      else if (svc === "luggage_bus") mail = (await afterPaidLb(s.id, lbHost)).mail;
      else if (svc === "guide_tour") mail = (await afterPaidGuide(s.id, host)).mail;
      if (!mail) continue;
      out.checked++;
      out[mail as keyof typeof out]++;
    }
    if (!r.has_more || !list.length) break;
    after = list[list.length - 1].id;
  }
  return NextResponse.json({ ok: true, ...out });
}
