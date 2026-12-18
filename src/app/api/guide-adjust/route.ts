/** Owner only: change a guide request (date, tour, riders, name, language) before accepting.
 *  The key k comes from the link in our own 【受諾用】 mail. Same request no., new signed pay link. */
import { NextResponse, type NextRequest } from "next/server";
import { decodeGuide, encodeGuide, EMAIL_RE, type GuideReq } from "../../../lib/guide-request";
import { acceptReply, adminSigOk, checkGuide, guideDecideUrl, guidePaid, guidePayUrl } from "../../../lib/guide-server";
import { tourOf } from "../../guide-booking";
import { sendD2 } from "../../../lib/d2";

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const code = typeof body.r === "string" ? body.r : "";
  const base = decodeGuide(code);
  if (!base || !adminSigOk(code, typeof body.k === "string" ? body.k : "")) return NextResponse.json({ error: "このリンクは使えません。" }, { status: 403 });
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return NextResponse.json({ error: "not configured" }, { status: 503 });
  const t = tourOf(body.tour);
  const next: GuideReq = {
    ...base,
    lang: body.lang === "en" ? "en" : body.lang === "ja" ? "ja" : base.lang,
    tour: (t?.id ?? base.tour) as GuideReq["tour"],
    date: typeof body.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.date) ? body.date : base.date,
    riders: Number(body.riders) || base.riders,
    name: typeof body.name === "string" && body.name.trim() ? body.name.trim().slice(0, 80) : base.name,
    email: typeof body.email === "string" && EMAIL_RE.test(body.email.trim()) ? body.email.trim().slice(0, 120) : base.email,
    payBy: undefined,
  };
  const tt = tourOf(next.tour)!;
  if (!Number.isInteger(next.riders) || next.riders < tt.minRiders || next.riders > tt.maxRiders)
    return NextResponse.json({ error: `人数は${tt.minRiders}〜${tt.maxRiders}名です。` }, { status: 400 });
  try {
    if (await guidePaid(key, next.id)) return NextResponse.json({ error: "この受付番号はもう支払い済みです。" }, { status: 409 });
    const check = await checkGuide({ ...next, lang: "ja" }, key);
    if (!check.ok) return NextResponse.json({ error: check.message }, { status: 409 });
    const newCode = encodeGuide(next);
    const link = guidePayUrl((req.headers.get("host") ?? "").toLowerCase(), next.lang, newCode);
    if (!link) return NextResponse.json({ error: "not configured" }, { status: 503 });
    await sendD2({ source: "SITE_GUIDE", kind: "requested", ref: next.id, item: next.tour === "morning" ? "GUIDE_MORNING" : "GUIDE_DOWNHILL", name: next.name, email: next.email, lang: next.lang, start_date: next.date, people: next.riders, amount: check.price, list: check.list ?? undefined, note: "社長が変えて受けた（/guided/adjust）" });
    return NextResponse.json({ ok: true, price: check.price, list: check.list, payUrl: link, reply: acceptReply(next, link, check.price), decideUrl: next.email ? guideDecideUrl((req.headers.get("host") ?? "").toLowerCase(), newCode) : null });
  } catch {
    return NextResponse.json({ error: "確認できませんでした。少し待ってもう一度。" }, { status: 502 });
  }
}
