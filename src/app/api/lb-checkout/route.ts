/** Luggage Bus: create a Stripe Checkout session for an instant booking.
 *  The price is computed here on the server (never trusted from the browser),
 *  and each day is capped at DAY_CAPACITY bags (all runs together), counted from
 *  paid bookings in Stripe + the manual bookings in the LBN運行管理 sheet.
 *  Needs STRIPE_SECRET_KEY (a restricted key: Checkout Sessions write,
 *  PaymentIntents read). Without it the API answers 503. */
import { NextResponse, type NextRequest } from "next/server";
import { stripeBase } from "../../../lib/stripe-base";
import { decodeReq, payExpired } from "../../../lib/lb-request";
import { reqSigOk, alreadyPaid } from "../../../lib/lb-sign";
import { checkReq } from "../../../lib/lb-check";
import { CANCEL_POLICY } from "../../luggage-bus";

type Lang = "en" | "ja";
const STRIPE = stripeBase();
const LB_ORIGIN = "https://luggagebusnakasendo.com";

async function stripe(path: string, key: string, init?: { method?: string; body?: URLSearchParams }) {
  const res = await fetch(`${STRIPE}${path}`, {
    method: init?.method ?? "GET",
    headers: {
      Authorization: `Bearer ${key}`,
      ...(init?.body ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
    },
    body: init?.body,
    cache: "no-store",
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json?.error?.message ?? `Stripe ${res.status}`);
  return json;
}

export async function POST(req: NextRequest) {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return NextResponse.json({ fallback: true }, { status: 503 });

  const body = await req.json().catch(() => ({}));
  // 2026-12-13 社長の機能一覧：正式予約・決済は、こちらが受けたときに送る支払いリンク（署名つき）からだけ。
  const code = typeof body.r === "string" ? body.r : "";
  const r = decodeReq(code);
  if (!r || !reqSigOk(code, typeof body.s === "string" ? body.s : ""))
    return NextResponse.json({ error: "This payment link is not valid. / このお支払いリンクは使えません。" }, { status: 403 });
  const lang: Lang = r.lang;
  const ja = lang === "ja";
  if (payExpired(r.payBy))
    return NextResponse.json({ error: ja ? "お支払いの期限が過ぎたため、この枠は外れました。ページから改めてご依頼ください。" : "The payment deadline has passed and the space was released. Please send a new request." }, { status: 410 });
  if (body.agree !== true)
    return NextResponse.json(
      { error: ja ? "キャンセルポリシーと補償への同意にチェックを入れてください。" : "Please tick the box to agree to the cancellation policy and compensation terms." },
      { status: 400 },
    );

  try {
    if (await alreadyPaid(key, r.id))
      return NextResponse.json({ error: ja ? "このご予約はお支払い済みです。" : "This booking has already been paid." }, { status: 409 });
    const check = await checkReq(r, key);
    if (!check.ok) return NextResponse.json({ error: check.message }, { status: 409 });
    const qs = check.qs;
    const multi = r.legs.length > 1;

    const host = (req.headers.get("host") ?? "").toLowerCase();
    const onLb = host.includes("luggagebusnakasendo.com");
    const origin = onLb ? LB_ORIGIN : `https://${host}`;
    const base = onLb ? "" : "/lb";
    const jaPath = ja ? "/ja" : "";

    const legName = (i: number) => {
      const q = qs[i];
      const d = r.legs[i].date;
      return ja
        ? `ラゲッジバス ${multi ? `${i + 1}日目 ` : ""}${d} ${q.from.label} → ${q.to.label} 荷物${r.bags}個`
        : `Luggage Bus ${multi ? `day ${i + 1} ` : ""}${d}: ${q.from.label} → ${q.to.label}, ${r.bags} bag${r.bags > 1 ? "s" : ""}`;
    };
    const legDesc = (i: number) => {
      const q = qs[i];
      return (
        q.parts.map((p) => `${p[lang]} ¥${p.yen.toLocaleString("en-US")}`).join(" + ") +
        (q.list > q.total
          ? ja
            ? `(オープンキャンペーン価格・定価 ¥${q.list.toLocaleString("en-US")})`
            : ` (opening campaign price; regular ¥${q.list.toLocaleString("en-US")})`
          : "") +
        (q.nextDay ? (ja ? "(翌日のお届け)" : " (delivered the next day)") : "")
      );
    };
    const meta: Record<string, string> = {
      service: "luggage_bus",
      req_id: r.id,
      date: r.legs[0].date,
      run: qs[0].run,
      from: qs[0].from.label,
      to: qs[0].to.label,
      bags: String(r.bags),
      name: r.name,
      lang,
      // 全日分の空き台数を数えるための一覧（日付|個数|翌日届け）。lb-capacity-server が読む。
      legs: r.legs.map((l, i) => `${l.date}|${r.bags}|${qs[i].nextDay ? 1 : 0}`).join(";"),
    };
    r.legs.forEach((l, i) => {
      const k = `d${i + 1}_`;
      if (multi) {
        meta[`${k}date`] = l.date;
        meta[`${k}from`] = qs[i].from.label;
        meta[`${k}to`] = qs[i].to.label;
      }
      if (l.fromBooking) meta[multi ? `${k}from_inn_booking` : "from_inn_booking_name"] = l.fromBooking;
      if (l.toBooking) meta[multi ? `${k}to_inn_booking` : "to_inn_booking_name"] = l.toBooking;
      if (l.fromPlace) meta[multi ? `${k}from_place` : "from_place_name"] = l.fromPlace;
      if (l.toPlace) meta[multi ? `${k}to_place` : "to_place_name"] = l.toPlace;
    });
    meta.agreed_cancel_policy = "7d_free_then_100";
    if (r.email) meta.email = r.email;
    meta.list_price_jpy = String(check.list);
    meta.charged_price_jpy = String(check.total);
    if (!multi && qs[0].nextDay) meta.delivery = "next_day";
    const name = multi ? (ja ? `ラゲッジバス ${r.legs.length}日分 荷物${r.bags}個` : `Luggage Bus, ${r.legs.length} days, ${r.bags} bags`) : legName(0);

    const p = new URLSearchParams();
    p.set("mode", "payment");
    p.set("locale", ja ? "ja" : "en");
    // 依頼のメールをStripeに渡す（無いとLinkの保存メールが入り、確認メールが依頼と別の宛先へ行く・12/21受入D04）
    if (r.email) p.set("customer_email", r.email);
    qs.forEach((q, i) => {
      p.set(`line_items[${i}][quantity]`, "1");
      p.set(`line_items[${i}][price_data][currency]`, "jpy");
      p.set(`line_items[${i}][price_data][unit_amount]`, String(q.total));
      p.set(`line_items[${i}][price_data][product_data][name]`, legName(i));
      p.set(`line_items[${i}][price_data][product_data][description]`, legDesc(i));
    });
    p.set("phone_number_collection[enabled]", "true");
    p.set("expires_at", String(Math.floor(Date.now() / 1000) + 30 * 60));
    p.set(
      "custom_text[submit][message]",
      ja
        ? `お支払いで予約確定です。${CANCEL_POLICY.ja}駅の預かり料は現地払いです。`
        : `Your booking is confirmed when you pay. ${CANCEL_POLICY.en} Station holding fees are paid on the spot.`,
    );
    p.set("success_url", `${origin}${base}${jaPath}/booked?session_id={CHECKOUT_SESSION_ID}`);
    p.set("cancel_url", `${origin}${base}${jaPath}/pay?r=${code}&s=${body.s}`);
    for (const [k, v] of Object.entries(meta)) {
      p.set(`metadata[${k}]`, v);
      p.set(`payment_intent_data[metadata][${k}]`, v);
    }
    p.set("payment_intent_data[description]", name);

    const session = await stripe("/checkout/sessions", key, { method: "POST", body: p });
    return NextResponse.json({ url: session.url });
  } catch {
    return NextResponse.json(
      { error: ja ? "決済画面を開けませんでした。少し待ってもう一度お試しください。" : "We couldn't open the payment page. Please try again in a moment." },
      { status: 502 },
    );
  }
}
