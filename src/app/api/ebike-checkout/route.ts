/** E-bike rental: create a Stripe Checkout session for an instant booking.
 *  Price and availability are computed here on the server, never trusted from the browser.
 *  Needs STRIPE_SECRET_KEY (Checkout Sessions write, PaymentIntents read). */
import { NextResponse, type NextRequest } from "next/server";
import { quote, spot, SIZE_LABEL, CANCEL_POLICY, PRICE_PER_BIKE, HOURS, type Lang } from "../../ebike-booking";
import { freeBikes, stripe } from "../../../lib/ebike-stock";
import { d2IsClosed, closedMessage } from "../../../lib/d2-calendar";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(req: NextRequest) {
  const key = process.env.STRIPE_SECRET_KEY;
  const body = await req.json().catch(() => ({}));
  const lang: Lang = body.lang === "ja" ? "ja" : "en";
  const ja = lang === "ja";
  if (!key)
    return NextResponse.json({ error: ja ? "ただいまオンライン予約を受け付けられません。メールでご連絡ください。" : "Online booking is unavailable right now. Please email us." }, { status: 503 });

  const input = {
    date: String(body.date ?? "").slice(0, 10),
    large: Number(body.large ?? 0),
    small: Number(body.small ?? 0),
    start: String(body.start ?? ""),
    finish: String(body.finish ?? ""),
  };
  const name = String(body.name ?? "").trim().slice(0, 80);
  const email = String(body.email ?? "").trim().slice(0, 120);
  if (!name) return NextResponse.json({ error: ja ? "お名前を入力してください。" : "Please enter your name." }, { status: 400 });
  if (!EMAIL_RE.test(email))
    return NextResponse.json({ error: ja ? "メールアドレスを確かめてください。" : "Please check your email address." }, { status: 400 });
  if (body.agree !== true)
    return NextResponse.json({ error: ja ? "キャンセルポリシーへの同意にチェックを入れてください。" : "Please tick the box to agree to the cancellation policy." }, { status: 400 });

  const q = quote(input, lang);
  if (!q.ok) return NextResponse.json({ error: q.message }, { status: 400 });
  if (await d2IsClosed("EBIKE", input.date)) return NextResponse.json({ error: closedMessage(lang) }, { status: 400 });

  try {
    const free = await freeBikes(key, input.date);
    if (q.large > free.large || q.small > free.small) {
      return NextResponse.json(
        {
          error: ja
            ? `この日の空きは MOVE XS ${free.large}台・VELMO PICO ${free.small}台です。台数か日付を変えてください。`
            : `Only ${free.large} MOVE XS and ${free.small} VELMO PICO left on that day. Please change the number of bikes or the date.`,
          free,
        },
        { status: 409 },
      );
    }

    const host = (req.headers.get("host") ?? "nakasendo-ebike.com").toLowerCase();
    const origin = `https://${host}`;
    const jaPath = ja ? "/ja" : "";
    const s = spot(input.start)!;
    const f = spot(input.finish)!;

    const title = ja
      ? `E-bikeレンタル ${input.date} ${q.bikes}台`
      : `E-bike rental ${input.date}: ${q.bikes} bike${q.bikes > 1 ? "s" : ""}`;
    const sizes = [
      q.large ? `${SIZE_LABEL.large[lang]} ×${q.large}` : "",
      q.small ? `${SIZE_LABEL.small[lang]} ×${q.small}` : "",
    ].filter(Boolean).join(" / ");
    const description = `${sizes} · ${s[lang]} → ${f[lang]} · ${HOURS[lang]}`;

    const meta: Record<string, string> = {
      service: "ebike_rental",
      date: input.date,
      large: String(q.large),
      small: String(q.small),
      start: s.en,
      finish: f.en,
      start_id: s.id,
      finish_id: f.id,
      name,
      email,
      lang,
      agreed_cancel_policy: "3d_full_2-1d_half_sameday_none",
    };

    const p = new URLSearchParams();
    p.set("mode", "payment");
    p.set("locale", ja ? "ja" : "en");
    p.set("customer_email", email);
    p.set("line_items[0][quantity]", String(q.bikes));
    p.set("line_items[0][price_data][currency]", "jpy");
    p.set("line_items[0][price_data][unit_amount]", String(PRICE_PER_BIKE));
    p.set("line_items[0][price_data][product_data][name]", title);
    p.set("line_items[0][price_data][product_data][description]", description);
    p.set("phone_number_collection[enabled]", "true");
    p.set("expires_at", String(Math.floor(Date.now() / 1000) + 30 * 60));
    p.set(
      "custom_text[submit][message]",
      ja ? `お支払いで予約確定です。${CANCEL_POLICY.ja}` : `Your booking is confirmed when you pay. ${CANCEL_POLICY.en}`,
    );
    p.set("success_url", `${origin}${jaPath}/rental/booked?session_id={CHECKOUT_SESSION_ID}`);
    p.set("cancel_url", `${origin}${jaPath}/rental/book`);
    for (const [k, v] of Object.entries(meta)) {
      p.set(`metadata[${k}]`, v);
      p.set(`payment_intent_data[metadata][${k}]`, v);
    }
    p.set("payment_intent_data[description]", title);
    p.set("payment_intent_data[receipt_email]", email);

    const session = await stripe("/checkout/sessions", key, { method: "POST", body: p });
    return NextResponse.json({ url: session.url });
  } catch {
    return NextResponse.json(
      { error: ja ? "決済画面を開けませんでした。少し待ってからもう一度お試しください。" : "We couldn't open the payment page. Please try again in a moment." },
      { status: 502 },
    );
  }
}
