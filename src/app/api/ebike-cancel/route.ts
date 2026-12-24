/** POST /api/ebike-cancel { b: payment_intent, t: token } → cancel with the rule-based refund. */
import { NextResponse, type NextRequest } from "next/server";
import { cancelBooking, loadForCancel } from "../../../lib/ebike-cancel";

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const v = await loadForCancel(String(body.b ?? ""), String(body.t ?? ""));
  if (!v) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const r = await cancelBooking(v);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 502 });
  return NextResponse.json({ ok: true, refunded: r.refunded });
}
