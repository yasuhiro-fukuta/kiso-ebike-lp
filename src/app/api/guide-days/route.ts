/** Guided tours: days that already have a tour (for the date picker). No names, only dates. */
import { NextResponse } from "next/server";
import { guideTakenDays } from "../../../lib/guide-server";

export const dynamic = "force-dynamic";

export async function GET() {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return NextResponse.json({ error: "not configured" }, { status: 503 });
  try {
    const taken = [...(await guideTakenDays(key))].sort();
    return NextResponse.json({ taken }, { headers: { "Cache-Control": "s-maxage=60" } });
  } catch {
    return NextResponse.json({ error: "stripe" }, { status: 502 });
  }
}
