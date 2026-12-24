/** GET /api/ebike-availability?date=YYYY-MM-DD → { large, small } bikes still free that day. */
import { NextResponse, type NextRequest } from "next/server";
import { dateProblem } from "../../ebike-booking";
import { freeBikes } from "../../../lib/ebike-stock";
import { d2IsClosed, closedMessage } from "../../../lib/d2-calendar";

export async function GET(req: NextRequest) {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return NextResponse.json({ error: "unavailable" }, { status: 503 });
  const date = (req.nextUrl.searchParams.get("date") ?? "").slice(0, 10);
  const lang = req.nextUrl.searchParams.get("lang") === "ja" ? "ja" : "en";
  const problem = dateProblem(date, lang);
  if (problem) return NextResponse.json({ large: 0, small: 0, closed: problem });
  if (await d2IsClosed("EBIKE", date)) return NextResponse.json({ large: 0, small: 0, closed: closedMessage(lang) });
  try {
    const free = await freeBikes(key, date);
    return NextResponse.json(free, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "unavailable" }, { status: 502 });
  }
}
