/** Guided tours: a guest is about to send a request by email. We check the day, then mail OUR inbox
 *  (GMAIL_USER) a copy with the ready-made acceptance reply (signed pay link inside). */
import { NextResponse, type NextRequest } from "next/server";
import nodemailer from "nodemailer";
import { decodeGuide, encodeGuide } from "../../../lib/guide-request";
import { checkGuide, guidePayUrl } from "../../../lib/guide-server";
import { tourOf, GUIDE_CANCEL_POLICY, priceText } from "../../guide-booking";
import { yen } from "../../ebike-booking";

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const r = decodeGuide(typeof body.r === "string" ? body.r : "");
  if (!r) return NextResponse.json({ error: "bad request" }, { status: 400 });
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return NextResponse.json({ error: "not configured" }, { status: 503 });
  const check = await checkGuide(r, key).catch(() => null);
  if (!check) return NextResponse.json({ error: "check failed" }, { status: 502 });
  if (!check.ok) return NextResponse.json({ error: check.message }, { status: 409 });

  const t = tourOf(r.tour)!;
  const ja = r.lang === "ja";
  const link = guidePayUrl((req.headers.get("host") ?? "").toLowerCase(), r.lang, encodeGuide(r));
  const user = process.env.GMAIL_USER;
  const pass = process.env.GMAIL_APP_PASSWORD;
  if (!link || !user || !pass) return NextResponse.json({ ok: true, mailed: false });

  const reply = ja
    ? [
        `${r.name} 様`,
        "",
        "ガイドツアーのご依頼ありがとうございます。",
        `${r.date} ${t.name.ja}、${r.riders}名でお受けできます。`,
        `下のページでお支払いいただくと、予約が確定します（${yen(check.price)}）。`,
        link,
        "",
        `キャンセル：${GUIDE_CANCEL_POLICY.ja}`,
        "テキストの返信は原則6時間以内です。当日のお急ぎはお電話ください（+81 90-3839-2354、WhatsApp通話可）。",
        "",
        "Yakkun / Beyond Nakasendo",
      ]
    : [
        `Dear ${r.name},`,
        "",
        "Thank you for your guided tour request.",
        `We can take it: ${t.name.en}, ${r.date}, ${r.riders} rider${r.riders > 1 ? "s" : ""}.`,
        `Your booking is confirmed when you pay on this page (${yen(check.price)}):`,
        link,
        "",
        `Cancellation: ${GUIDE_CANCEL_POLICY.en}`,
        "We usually reply to messages within 6 hours. If anything is urgent on the day, please call us (+81 90-3839-2354, WhatsApp calls OK).",
        "",
        "Yakkun / Beyond Nakasendo",
      ];
  const text = [
    `お客様からのガイド依頼メール（件名に ${r.id}）が届く前に、サイトで依頼ボタンが押されました。`,
    "この時点でプログラムが確認済み：月曜・休み・前日23時の締切／その日にほかのツアーが入っていない／E-bikeの空き台数。",
    "",
    `受付番号：${r.id}`,
    `ツアー：${t.name.ja}`,
    `日付：${r.date}`,
    `人数：${r.riders}名`,
    `氏名：${r.name}`,
    ...(r.stay ? [`宿：${r.stay}`] : []),
    ...(r.note ? [`連絡事項：${r.note}`] : []),
    `請求額：${priceText(t, r.riders, "ja")}`,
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
    await nodemailer.createTransport({ service: "gmail", auth: { user, pass } }).sendMail({
      from: `"Beyond Nakasendo 受付" <${user}>`,
      to: user,
      subject: `【受諾用】ガイド依頼 ${r.id} ${r.date} ${t.name.ja} ${r.riders}名`,
      text,
    });
    return NextResponse.json({ ok: true, mailed: true });
  } catch {
    return NextResponse.json({ ok: true, mailed: false });
  }
}
