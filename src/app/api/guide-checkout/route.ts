/** Guided tours: pay from the signed link we sent (Stripe Checkout). Formal booking = payment. */
import { NextResponse, type NextRequest } from "next/server";
import { decodeGuide, payExpired } from "../../../lib/guide-request";
import { checkGuide, guidePaid, guideSigOk } from "../../../lib/guide-server";
import { stripe } from "../../../lib/ebike-stock";
import { tourOf } from "../../guide-booking";

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const code = typeof body.r === "string" ? body.r : "";
  const r = decodeGuide(code);
  if (!r || !guideSigOk(code, typeof body.s === "string" ? body.s : ""))
    return NextResponse.json({ error: "This payment link is not valid. / このお支払いリンクは使えません。" }, { status: 403 });
  const ja = r.lang === "ja";
  if (payExpired(r.payBy))
    return NextResponse.json({ error: ja ? "お支払いの期限が過ぎたため、この枠は外れました。ページから改めてご依頼ください。" : "The payment deadline has passed and the slot was released. Please send a new request." }, { status: 410 });
  if (body.agree !== true)
    return NextResponse.json({ error: ja ? "キャンセルポリシーへの同意にチェックを入れてください。" : "Please tick the box to agree to the cancellation policy." }, { status: 400 });
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return NextResponse.json({ error: "not configured" }, { status: 503 });
  try {
    if (await guidePaid(key, r.id)) return NextResponse.json({ error: ja ? "このご予約はお支払い済みです。" : "This booking has already been paid." }, { status: 409 });
    const check = await checkGuide(r, key);
    if (!check.ok) return NextResponse.json({ error: check.message }, { status: 409 });
    const t = tourOf(r.tour)!;
    const host = (req.headers.get("host") ?? "").toLowerCase();
    const origin = host.includes("nakasendo-ebike.com") ? "https://nakasendo-ebike.com" : `https://${host}`;
    const jp = ja ? "/ja" : "";
    const meta: Record<string, string> = {
      service: "guide_tour",
      req_id: r.id,
      tour: r.tour,
      date: r.date,
      riders: String(r.riders),
      bikes: String(r.riders),
      name: r.name,
      lang: r.lang,
      ...(r.email ? { email: r.email } : {}),
      agreed_cancel_policy: "3d_full_1d_half_0",
      charged_price_jpy: String(check.price),
      ...(check.list ? { list_price_jpy: String(check.list) } : {}),
      ...(r.stay ? { stay: r.stay } : {}),
      ...(r.note ? { note: r.note.slice(0, 450) } : {}),
    };
    const p = new URLSearchParams();
    p.set("mode", "payment");
    p.set("locale", ja ? "ja" : "en");
    // 依頼のメールをStripeに渡す（無いとLinkの保存メールが入り、確認メールが依頼と別の宛先へ行く・12/21受入D04）
    if (r.email) p.set("customer_email", r.email);
    p.set("success_url", `${origin}${jp}/guided/booked?session_id={CHECKOUT_SESSION_ID}`);
    p.set("cancel_url", `${origin}${jp}/guided/pay?r=${code}&s=${body.s}`);
    p.set("expires_at", String(Math.floor(Date.now() / 1000) + 30 * 60));
    p.set("phone_number_collection[enabled]", "true");
    p.set("line_items[0][quantity]", "1");
    p.set("line_items[0][price_data][currency]", "jpy");
    p.set("line_items[0][price_data][unit_amount]", String(check.price));
    p.set("line_items[0][price_data][product_data][name]", `${ja ? t.name.ja : t.name.en} ${r.date} · ${r.riders}${ja ? "名" : " riders"}`);
    for (const [k, v] of Object.entries(meta)) {
      p.set(`metadata[${k}]`, v);
      p.set(`payment_intent_data[metadata][${k}]`, v);
    }
    const s = await stripe("/checkout/sessions", key, { method: "POST", body: p });
    return NextResponse.json({ url: s.url });
  } catch {
    return NextResponse.json({ error: ja ? "決済画面を開けませんでした。少し待ってもう一度お試しください。" : "We couldn't open the payment page. Please try again in a moment." }, { status: 502 });
  }
}
