/** Owner only: change a luggage-bus request (days, places, bags, name, language) before accepting.
 *  The key k comes from the link in our own 【受諾用】 mail. Same request no., new signed pay link. */
import { NextResponse, type NextRequest } from "next/server";
import { decodeReq, encodeReq, LB_MAX_DAYS, EMAIL_RE, type LbReq } from "../../../lib/lb-request";
import { checkReq } from "../../../lib/lb-check";
import { alreadyPaid, payUrl } from "../../../lib/lb-sign";
import { acceptReplyLb, lbAdminOk, lbDecideUrl } from "../../../lib/lb-accept";
import { sendD2 } from "../../../lib/d2";
import { lbEvent } from "../../../lib/lb-d2";

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const code = typeof body.r === "string" ? body.r : "";
  const base = decodeReq(code);
  if (!base || !lbAdminOk(code, typeof body.k === "string" ? body.k : "")) return NextResponse.json({ error: "このリンクは使えません。" }, { status: 403 });
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return NextResponse.json({ error: "not configured" }, { status: 503 });
  const legsIn = Array.isArray(body.legs) ? body.legs : base.legs;
  if (legsIn.length < 1 || legsIn.length > LB_MAX_DAYS) return NextResponse.json({ error: `日数は1〜${LB_MAX_DAYS}日です。` }, { status: 400 });
  const next: LbReq = {
    ...base,
    lang: body.lang === "en" ? "en" : body.lang === "ja" ? "ja" : base.lang,
    name: str(body.name, 80) || base.name,
    email: EMAIL_RE.test(str(body.email, 120)) ? str(body.email, 120) : base.email,
    payBy: undefined,
    bags: Number(body.bags) || base.bags,
    legs: legsIn.map((l: Record<string, unknown>) => ({
      date: str(l.date, 10),
      from: str(l.from, 120),
      to: str(l.to, 120),
      fromBooking: str(l.fromBooking, 80) || undefined,
      toBooking: str(l.toBooking, 80) || undefined,
      fromPlace: str(l.fromPlace, 80) || undefined,
      toPlace: str(l.toPlace, 80) || undefined,
    })),
  };
  if (!Number.isInteger(next.bags) || next.bags < 1 || next.bags > 20) return NextResponse.json({ error: "個数は1〜20個です。" }, { status: 400 });
  if (next.legs.some((l) => !/^\d{4}-\d{2}-\d{2}$/.test(l.date) || !l.from || !l.to)) return NextResponse.json({ error: "日付・出発・届け先を入れてください。" }, { status: 400 });
  try {
    if (await alreadyPaid(key, next.id)) return NextResponse.json({ error: "この受付番号はもう支払い済みです。" }, { status: 409 });
    const check = await checkReq({ ...next, lang: "ja" }, key);
    if (!check.ok) return NextResponse.json({ error: check.message }, { status: 409 });
    const link = payUrl((req.headers.get("host") ?? "").toLowerCase(), next.lang, encodeReq(next));
    if (!link) return NextResponse.json({ error: "not configured" }, { status: 503 });
    await sendD2({ ...lbEvent("requested", next, check.qs, check.total, check.list), note: "社長が変えて受けた（/adjust）" });
    return NextResponse.json({ ok: true, price: check.total, list: check.list, payUrl: link, reply: acceptReplyLb(next, check.qs, check.total, link), decideUrl: next.email ? lbDecideUrl((req.headers.get("host") ?? "").toLowerCase(), encodeReq(next)) : null });
  } catch {
    return NextResponse.json({ error: "確認できませんでした。少し待ってもう一度。" }, { status: 502 });
  }
}
