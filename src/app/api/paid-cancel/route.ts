/** POST /api/paid-cancel { k: "lb"|"guide", b: payment_intent, t: token } → cancel with the rule-based refund. */
import { NextResponse, type NextRequest } from "next/server";
import { cancelPaid, loadPaidForCancel, type PaidKind } from "../../../lib/paid-cancel";

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const k: PaidKind | null = body.k === "lb" ? "lb" : body.k === "guide" ? "guide" : null;
  if (!k) return NextResponse.json({ error: "bad_kind" }, { status: 400 });
  const v = await loadPaidForCancel(k, String(body.b ?? ""), String(body.t ?? ""));
  if (!v) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const r = await cancelPaid(v);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 502 });
  return NextResponse.json({ ok: true, refunded: r.refunded });
}
