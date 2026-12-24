/** Guided tours: a guest is about to send a request by email. We check the day, then mail OUR inbox
 *  (GMAIL_USER) a copy with the ready-made acceptance reply (signed pay link inside). */
import { NextResponse, type NextRequest } from "next/server";
import { mailTransport } from "../../../lib/mailer";
import { decodeGuide, encodeGuide } from "../../../lib/guide-request";
import { acceptReply, checkGuide, guideAdjustUrl, guideDecideUrl, guidePayUrl } from "../../../lib/guide-server";
import { tourOf, priceText } from "../../guide-booking";
import { sendD2 } from "../../../lib/d2";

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
  await sendD2({ source: "SITE_GUIDE", kind: "requested", ref: r.id, item: r.tour === "morning" ? "GUIDE_MORNING" : "GUIDE_DOWNHILL", name: r.name, email: r.email, lang: r.lang, start_date: r.date, people: r.riders, amount: check.price, list: check.list ?? undefined, note: [r.stay && `宿：${r.stay}`, r.note].filter(Boolean).join(" / ") || undefined });
  const link = guidePayUrl((req.headers.get("host") ?? "").toLowerCase(), r.lang, encodeGuide(r));
  const user = process.env.GMAIL_USER;
  const pass = process.env.GMAIL_APP_PASSWORD;
  if (!link || !user || !pass) return NextResponse.json({ ok: true, mailed: false });

  const reply = acceptReply(r, link, check.price).split("\n");
  const adjust = guideAdjustUrl((req.headers.get("host") ?? "").toLowerCase(), encodeGuide(r));
  const decide = r.email ? guideDecideUrl((req.headers.get("host") ?? "").toLowerCase(), encodeGuide(r)) : null;
  const text = [
    `お客様からのガイド依頼メール（件名に ${r.id}）が届く前に、サイトで依頼ボタンが押されました。`,
    "この時点でプログラムが確認済み：月曜・休み・前日23時の締切／その日にほかのツアーが入っていない／E-bikeの空き台数。",
    "",
    `受付番号：${r.id}`,
    `ツアー：${t.name.ja}`,
    `日付：${r.date}`,
    `人数：${r.riders}名`,
    `氏名：${r.name}`,
    ...(r.email ? [`メール：${r.email}`] : []),
    ...(r.stay ? [`宿：${r.stay}`] : []),
    ...(r.note ? [`連絡事項：${r.note}`] : []),
    `請求額：${priceText(t, r.riders, "ja")}`,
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
    "■ 日付・人数・ツアー・名前を変えて受ける場合（メールでのやり取りで変わったとき）：",
    "下のページで直すと、料金を計算し直した新しい支払いリンクと、貼る返信文が出ます（このリンクは社内用。お客様に送らない）。",
    adjust ?? "（作れませんでした）",
    "",
    "■ 受けない場合：お客様のメールに、お断りの返信をしてください（このメールは捨ててかまいません）。",
    "依頼ボタンを押したあとメールを送らなかったお客様もいます。お客様のメールが届いた分だけ対応してください。",
  ].join("\n");
  try {
    await mailTransport(user, pass).sendMail({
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
