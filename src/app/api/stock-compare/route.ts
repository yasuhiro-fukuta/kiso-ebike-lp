/** POST /api/stock-compare {token, from?, to?} → { free: {date: {large, small}} }
 *  The new Dolphin (d2) calls this every hour and compares with its own stock (M13 − T12); a difference becomes a
 *  warning in 定時チェック (表v2 24・2026-12-17). Token = D2_API_TOKEN. Only days with bookings are returned. */
import { NextResponse, type NextRequest } from "next/server";
import { freeByDay } from "../../../lib/ebike-stock";
import { jstNow } from "../../ebike-booking";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { token?: string; from?: string; to?: string };
  const want = process.env.D2_API_TOKEN;
  if (!want || body.token !== want) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return NextResponse.json({ error: "not configured" }, { status: 503 });
  const iso = /^\d{4}-\d{2}-\d{2}$/;
  const from = iso.test(String(body.from)) ? String(body.from) : jstNow().today;
  const to = iso.test(String(body.to)) ? String(body.to) : new Date(Date.parse(`${from}T00:00:00Z`) + 90 * 86400000).toISOString().slice(0, 10);
  try {
    return NextResponse.json({ ok: true, from, to, free: await freeByDay(key, from, to) });
  } catch {
    return NextResponse.json({ error: "stripe" }, { status: 502 });
  }
}
