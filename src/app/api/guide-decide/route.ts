/** Owner-only: accept or decline a guide request with one button. Accept = the program re-checks the day,
 *  sets a pay-by time and emails the guest the signed pay link. Decline = a polite no by email. */
import { NextResponse, type NextRequest } from "next/server";
import { mailTransport } from "../../../lib/mailer";
import { decodeGuide, encodeGuide, payDeadline } from "../../../lib/guide-request";
import { acceptReply, adminSigOk, checkGuide, declineReply, guidePaid, guidePayUrl } from "../../../lib/guide-server";
import { sendD2 } from "../../../lib/d2";
import { tourOf } from "../../guide-booking";

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const code = typeof body.r === "string" ? body.r : "";
  const r = decodeGuide(code);
  if (!r || !adminSigOk(code, typeof body.k === "string" ? body.k : "")) return NextResponse.json({ error: "リンクが正しくありません。" }, { status: 403 });
  const act = body.a === "accept" ? "accept" : body.a === "decline" ? "decline" : null;
  if (!act) return NextResponse.json({ error: "承認かお断りを選んでください。" }, { status: 400 });
  if (!r.email) return NextResponse.json({ error: "この依頼にはお客様のメールアドレスがありません。お客様のメールに手で返信してください。" }, { status: 422 });
  const key = process.env.STRIPE_SECRET_KEY;
  const user = process.env.GMAIL_USER;
  const pass = process.env.GMAIL_APP_PASSWORD;
  if (!key || !user || !pass) return NextResponse.json({ error: "not configured" }, { status: 503 });
  if (await guidePaid(key, r.id).catch(() => false)) return NextResponse.json({ error: "この依頼はもうお支払い済みです。" }, { status: 409 });
  const t = tourOf(r.tour)!;
  const item = r.tour === "morning" ? "GUIDE_MORNING" : "GUIDE_DOWNHILL";
  const mail = mailTransport(user, pass);

  if (act === "decline") {
    const m = declineReply(r);
    await mail.sendMail({ from: `"Beyond Nakasendo" <${user}>`, to: r.email, bcc: user, replyTo: user, subject: m.subject, text: m.text });
    await sendD2({ source: "SITE_GUIDE", kind: "declined", ref: r.id, item, name: r.name, lang: r.lang, start_date: r.date, people: r.riders, email: r.email });
    return NextResponse.json({ ok: true, done: "declined", to: r.email });
  }

  const check = await checkGuide(r, key).catch(() => null);
  if (!check) return NextResponse.json({ error: "空きの確認に失敗しました。少し待ってもう一度押してください。" }, { status: 502 });
  if (!check.ok) return NextResponse.json({ error: `今は受けられません：${check.message}` }, { status: 409 });
  const payBy = payDeadline(r.date);
  const signed = { ...r, payBy };
  const host = (req.headers.get("host") ?? "").toLowerCase();
  const link = guidePayUrl(host, r.lang, encodeGuide(signed));
  if (!link) return NextResponse.json({ error: "not configured" }, { status: 503 });
  const ja = r.lang === "ja";
  await mail.sendMail({
    from: `"Beyond Nakasendo" <${user}>`,
    to: r.email,
    bcc: user,
    replyTo: user,
    subject: ja ? `ガイドツアーのお支払いのご案内（${r.id}）` : `Your guided tour: payment link (${r.id})`,
    text: acceptReply(signed, link, check.price),
  });
  await sendD2({ source: "SITE_GUIDE", kind: "approved", ref: r.id, item, name: r.name, lang: r.lang, start_date: r.date, people: r.riders, amount: check.price, list: check.list ?? undefined, email: r.email, pay_by: payBy, note: `${t.name.ja}` });
  return NextResponse.json({ ok: true, done: "accepted", to: r.email, payBy, price: check.price });
}
