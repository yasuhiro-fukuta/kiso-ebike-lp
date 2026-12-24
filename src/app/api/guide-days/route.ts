/** Guided tours: days that already have a tour (for the date picker). No names, only dates. */
import { NextResponse } from "next/server";
import { guideTakenDays } from "../../../lib/guide-server";
import { d2ClosedDays, d2NoCarDays } from "../../../lib/d2-calendar";

export const dynamic = "force-dynamic";

export async function GET() {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return NextResponse.json({ error: "not configured" }, { status: 503 });
  try {
    const taken = [...(await guideTakenDays(key))].sort();
    // 休業日（新ドルフィン M15_休業日）も選べない日として返す
    const closed = await d2ClosedDays("GUIDE");
    // 車が荷物運びで埋まっている日（下りツアーだけ選べない）
    const noCar = await d2NoCarDays("GUIDE");
    return NextResponse.json({ taken, closed, noCar }, { headers: { "Cache-Control": "s-maxage=60" } });
  } catch {
    return NextResponse.json({ error: "stripe" }, { status: 502 });
  }
}
