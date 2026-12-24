/** Luggage Bus: a guest is about to send a booking request by email.
 *  We check the day, then mail OUR inbox (GMAIL_USER) a copy with the ready-made
 *  acceptance reply (pay link inside). The guest's own mail goes out from their mail app.
 *  Needs GMAIL_USER / GMAIL_APP_PASSWORD (to mail us) and STRIPE_SECRET_KEY (to sign the link). */
import { NextResponse, type NextRequest } from "next/server";
import { mailTransport } from "../../../lib/mailer";
import { decodeReq, encodeReq, yenText, LB_MAIL } from "../../../lib/lb-request";
import { checkReq } from "../../../lib/lb-check";
import { payUrl } from "../../../lib/lb-sign";
import { acceptReplyLb, legLines, lbAdjustUrl, lbDecideUrl } from "../../../lib/lb-accept";
import { sendD2 } from "../../../lib/d2";
import { lbEvent } from "../../../lib/lb-d2";

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const r = decodeReq(typeof body.r === "string" ? body.r : "");
  if (!r) return NextResponse.json({ error: "bad request" }, { status: 400 });
  const ja = r.lang === "ja";

  const check = await checkReq(r, process.env.STRIPE_SECRET_KEY).catch(() => null);
  if (!check) return NextResponse.json({ error: "check failed" }, { status: 502 });
  if (!check.ok) return NextResponse.json({ error: check.message }, { status: 409 });

  await sendD2(lbEvent("requested", r, check.qs, check.total, check.list));
  const code = encodeReq(r);
  const link = payUrl((req.headers.get("host") ?? "").toLowerCase(), r.lang, code);
  const user = process.env.GMAIL_USER;
  const pass = process.env.GMAIL_APP_PASSWORD;
  if (!link || !user || !pass) return NextResponse.json({ ok: true, mailed: false });

  const multi = r.legs.length > 1;
  const reply = acceptReplyLb(r, check.qs, check.total, link).split("\n");
  const adjust = lbAdjustUrl((req.headers.get("host") ?? "").toLowerCase(), code);
  const decide = r.email ? lbDecideUrl((req.headers.get("host") ?? "").toLowerCase(), code) : null;
  const bookingNames = r.legs.flatMap((l, i) => [
    ...(l.fromBooking ? [`${multi ? `${i + 1}日目 ` : ""}出発の宿の予約名：${l.fromBooking}`] : []),
    ...(l.toBooking ? [`${multi ? `${i + 1}日目 ` : ""}届け先の宿の予約名：${l.toBooking}`] : []),
  ]);
  const text = [
    `お客様からの予約依頼メール（件名に ${r.id}）が届く前に、サイトで依頼ボタンが押されました。`,
    "空きはこの時点でプログラムが確認済みです（休業日・1日20個、全日分）。",
    "",
    `受付番号：${r.id}`,
    `氏名：${r.name}`,
    ...(r.email ? [`メール：${r.email}`] : []),
    `個数：${r.bags}個`,
    ...legLines(r, check.qs, "ja"),
    ...bookingNames,
    `請求額：${yenText(check.total)}（定価 ${yenText(check.list)}）`,
    "",
    ...(decide
      ? [
          "■ 承認・お断り（ボタン1つ。お客様のメールへ自動で送ります。承認すると支払いリンクと期限が届きます）：",
          decide,
          "（このリンクは社内用。お客様に送らない）",
          "",
          "■ 手で返信する場合：お客様のメールに返信して、下の文をそのまま貼って送ってください。",
        ]
      : ["■ 受ける場合：お客様のメールに返信して、下の文をそのまま貼って送ってください。"]),
    "--------",
    ...reply,
    "--------",
    "",
    "■ 日付・個数・区間・名前を変えて受ける場合（メールでのやり取りで変わったとき）：",
    "下のページで直すと、料金を計算し直した新しい支払いリンクと、貼る返信文が出ます（このリンクは社内用。お客様に送らない）。",
    adjust ?? "（作れませんでした）",
    "",
    "■ 受けない場合：お客様のメールに、お断りの返信をしてください（このメールは捨ててかまいません）。",
    "依頼ボタンを押したあとメールを送らなかったお客様もいます。お客様のメールが届いた分だけ対応してください。",
  ].join("\n");
  const first = r.legs[0];
  const subjectRoute = multi ? `${first.date}〜${r.legs[r.legs.length - 1].date}（${r.legs.length}日分）` : `${first.date} ${check.qs[0].from.label}→${check.qs[0].to.label}`;

  try {
    const transport = mailTransport(user, pass);
    await transport.sendMail({
      from: `"Luggage Bus 受付" <${user}>`,
      to: user === LB_MAIL ? LB_MAIL : user,
      subject: `【受諾用】ラゲッジバス予約依頼 ${r.id} ${subjectRoute} ${r.bags}個`,
      text,
    });
    return NextResponse.json({ ok: true, mailed: true });
  } catch {
    return NextResponse.json({ ok: true, mailed: false });
  }
}
