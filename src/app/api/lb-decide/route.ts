/** Owner-only: accept or decline a luggage request with one button. Accept = the program re-checks every day,
 *  sets a pay-by time and emails the guest the signed pay link. Decline = a polite no by email. */
import { NextResponse, type NextRequest } from "next/server";
import { mailTransport } from "../../../lib/mailer";
import { decodeReq, encodeReq, payDeadline } from "../../../lib/lb-request";
import { checkReq } from "../../../lib/lb-check";
import { alreadyPaid, payUrl } from "../../../lib/lb-sign";
import { acceptReplyLb, declineReplyLb, lbAdminOk, lbSite } from "../../../lib/lb-accept";
import { sendD2 } from "../../../lib/d2";
import { lbEvent } from "../../../lib/lb-d2";

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const code = typeof body.r === "string" ? body.r : "";
  const r = decodeReq(code);
  if (!r || !lbAdminOk(code, typeof body.k === "string" ? body.k : "")) return NextResponse.json({ error: "リンクが正しくありません。" }, { status: 403 });
  const act = body.a === "accept" ? "accept" : body.a === "decline" ? "decline" : null;
  if (!act) return NextResponse.json({ error: "承認かお断りを選んでください。" }, { status: 400 });
  if (!r.email) return NextResponse.json({ error: "この依頼にはお客様のメールアドレスがありません。お客様のメールに手で返信してください。" }, { status: 422 });
  const key = process.env.STRIPE_SECRET_KEY;
  const user = process.env.GMAIL_USER;
  const pass = process.env.GMAIL_APP_PASSWORD;
  if (!key || !user || !pass) return NextResponse.json({ error: "not configured" }, { status: 503 });
  if (await alreadyPaid(key, r.id).catch(() => false)) return NextResponse.json({ error: "この依頼はもうお支払い済みです。" }, { status: 409 });
  const host = (req.headers.get("host") ?? "").toLowerCase();
  const mail = mailTransport(user, pass);
  const check = await checkReq(r, key).catch(() => null);

  if (act === "decline") {
    const m = declineReplyLb(r, lbSite(host));
    await mail.sendMail({ from: `"Luggage Bus Nakasendo" <${user}>`, to: r.email, bcc: user, replyTo: user, subject: m.subject, text: m.text });
    await sendD2({ ...lbEvent("declined", r, check && check.ok ? check.qs : [], check && check.ok ? check.total : 0, check && check.ok ? check.list : 0) });
    return NextResponse.json({ ok: true, done: "declined", to: r.email });
  }

  if (!check) return NextResponse.json({ error: "空きの確認に失敗しました。少し待ってもう一度押してください。" }, { status: 502 });
  if (!check.ok) return NextResponse.json({ error: `今は受けられません：${check.message}` }, { status: 409 });
  const payBy = payDeadline(r.legs[0].date);
  const signed = { ...r, payBy };
  const link = payUrl(host, r.lang, encodeReq(signed));
  if (!link) return NextResponse.json({ error: "not configured" }, { status: 503 });
  const ja = r.lang === "ja";
  await mail.sendMail({
    from: `"Luggage Bus Nakasendo" <${user}>`,
    to: r.email,
    bcc: user,
    replyTo: user,
    subject: ja ? `ラゲッジバス中山道のお支払いのご案内（${r.id}）` : `Luggage Bus Nakasendo: payment link (${r.id})`,
    text: acceptReplyLb(signed, check.qs, check.total, link),
  });
  await sendD2({ ...lbEvent("approved", signed, check.qs, check.total, check.list), pay_by: payBy });
  return NextResponse.json({ ok: true, done: "accepted", to: r.email, payBy, price: check.total });
}
