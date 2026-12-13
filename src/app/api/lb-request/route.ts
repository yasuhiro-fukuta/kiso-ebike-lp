/** Luggage Bus: a guest is about to send a booking request by email.
 *  We check the day, then mail OUR inbox (GMAIL_USER) a copy with the ready-made
 *  acceptance reply (pay link inside). The guest's own mail goes out from their mail app.
 *  Needs GMAIL_USER / GMAIL_APP_PASSWORD (to mail us) and STRIPE_SECRET_KEY (to sign the link). */
import { NextResponse, type NextRequest } from "next/server";
import nodemailer from "nodemailer";
import { decodeReq, encodeReq, yenText, LB_MAIL } from "../../../lib/lb-request";
import { checkReq } from "../../../lib/lb-check";
import { payUrl } from "../../../lib/lb-sign";
import { CANCEL_POLICY } from "../../luggage-bus";

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const r = decodeReq(typeof body.r === "string" ? body.r : "");
  if (!r) return NextResponse.json({ error: "bad request" }, { status: 400 });
  const ja = r.lang === "ja";

  const check = await checkReq(r, process.env.STRIPE_SECRET_KEY).catch(() => null);
  if (!check) return NextResponse.json({ error: "check failed" }, { status: 502 });
  if (!check.ok) return NextResponse.json({ error: check.message }, { status: 409 });

  const code = encodeReq(r);
  const link = payUrl((req.headers.get("host") ?? "").toLowerCase(), r.lang, code);
  const user = process.env.GMAIL_USER;
  const pass = process.env.GMAIL_APP_PASSWORD;
  if (!link || !user || !pass) return NextResponse.json({ ok: true, mailed: false });

  const q = check.q;
  const reply = ja
    ? [
        `${r.name} 様`,
        "",
        "ラゲッジバス中山道へのご予約依頼ありがとうございます。",
        `${r.date} ${q.from.label} → ${q.to.label}、荷物${r.bags}個、お受けできます。`,
        `下のページでお支払いいただくと、予約が確定します（${yenText(q.total)}）。`,
        link,
        "",
        `キャンセル：${CANCEL_POLICY.ja}`,
        "テキストの返信は原則6時間以内です。当日のお急ぎはお電話ください（+81 90-3839-2354、WhatsApp通話可）。",
        "",
        "Yakkun / Luggage Bus Nakasendo",
      ]
    : [
        `Dear ${r.name},`,
        "",
        "Thank you for your booking request with Luggage Bus Nakasendo.",
        `We can take it: ${r.date}, ${q.from.label} → ${q.to.label}, ${r.bags} bag${r.bags > 1 ? "s" : ""}.`,
        `Your booking is confirmed when you pay on this page (${yenText(q.total)}):`,
        link,
        "",
        `Cancellation: ${CANCEL_POLICY.en}`,
        "We usually reply to messages within 6 hours. If anything is urgent on the day, please call us (+81 90-3839-2354, WhatsApp calls OK).",
        "",
        "Yakkun / Luggage Bus Nakasendo",
      ];
  const text = [
    `お客様からの予約依頼メール（件名に ${r.id}）が届く前に、サイトで依頼ボタンが押されました。`,
    "空きはこの時点でプログラムが確認済みです（休業日・1日20個）。",
    "",
    `受付番号：${r.id}`,
    `日付：${r.date}${q.nextDay ? "（翌日のお届け）" : ""}`,
    `区間：${q.from.label}${r.fromPlace ? `（${r.fromPlace}）` : ""} → ${q.to.label}${r.toPlace ? `（${r.toPlace}）` : ""}`,
    `個数：${r.bags}個`,
    `氏名：${r.name}`,
    ...(r.fromBooking ? [`出発の宿の予約名：${r.fromBooking}`] : []),
    ...(r.toBooking ? [`届け先の宿の予約名：${r.toBooking}`] : []),
    `請求額：${yenText(q.total)}（定価 ${yenText(q.list)}）`,
    "",
    "■ 受ける場合：お客様のメールに返信して、下の文をそのまま貼って送ってください。",
    "--------",
    ...reply,
    "--------",
    "",
    "■ 受けない場合：お客様のメールに、お断りの返信をしてください（このメールは捨ててかまいません）。",
    "依頼ボタンを押したあとメールを送らなかったお客様もいます。お客様のメールが届いた分だけ対応してください。",
  ].join("\n");

  try {
    const transport = nodemailer.createTransport({ service: "gmail", auth: { user, pass } });
    await transport.sendMail({
      from: `"Luggage Bus 受付" <${user}>`,
      to: user === LB_MAIL ? LB_MAIL : user,
      subject: `【受諾用】ラゲッジバス予約依頼 ${r.id} ${r.date} ${q.from.label}→${q.to.label} ${r.bags}個`,
      text,
    });
    return NextResponse.json({ ok: true, mailed: true });
  } catch {
    return NextResponse.json({ ok: true, mailed: false });
  }
}
