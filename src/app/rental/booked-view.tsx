import { headers } from "next/headers";
import { CheckCircle2, FileSignature, Mail } from "lucide-react";
import { SiteNav, SiteFooter } from "../chrome";
import { CONSENT_FORM_URL, HOURS, SIZE_LABEL, yen, type Lang } from "../ebike-booking";
import { loadPaidBooking, sendConfirmOnce } from "../../lib/ebike-confirm";
import { PHONE, PHONE_TEL, SUPPORT_MAILTO } from "../site";
import { sendD2 } from "../../lib/d2";

/** Shown after Stripe Checkout. Says "confirmed" only when Stripe says the payment went through,
 *  and sends the confirmation email the first time it is shown. */
export async function EbikeBookedView({ lang, sessionId }: { lang: Lang; sessionId?: string }) {
  const ja = lang === "ja";
  const host = (await headers()).get("host") ?? "nakasendo-ebike.com";
  const b = await loadPaidBooking(sessionId, `https://${host}`);
  const mail = b ? await sendConfirmOnce(b) : "off";
  if (b) await sendD2({ source: "SITE_EBIKE", kind: "paid", ref: b.paymentIntent, item: "EBIKE", name: b.name, email: b.email, lang: b.lang, start_date: b.date, end_date: b.date, start_place: b.start, end_place: b.finish, qty: b.large + b.small, large: b.large, small: b.small, amount: b.total, payment: { id: b.paymentIntent, amount: b.total } });

  return (
    <div className="lp">
      <SiteNav lang={lang} />
      <header className="page-head bk-head">
        <span className="eyebrow">{ja ? "ご予約" : "Your booking"}</span>
        <h1>
          {b
            ? ja ? "予約が確定しました。" : "Your e-bikes are booked."
            : ja ? "お支払いを確認できませんでした。" : "We couldn't confirm a payment."}
        </h1>
        <p>
          {b
            ? mail === "sent" || mail === "already"
              ? ja ? `確認メールを ${b.email} にお送りしました。` : `A confirmation email is on its way to ${b.email}.`
              : ja ? "お支払いありがとうございます。領収書はStripeからメールで届きます。" : "Thank you for your payment. Your receipt arrives from Stripe by email."
            : ja
              ? "お支払いが済んでいる場合は、メールでご連絡ください。確かめてお返事します。"
              : "If you did pay, please email us and we'll check it for you."}
        </p>
      </header>

      {b && (
        <section className="bk-sec">
          <div className="lb-table-wrap">
            <table className="lb-table lb-compare">
              <tbody>
                <tr><th scope="row">{ja ? "日付" : "Date"}</th><td className="us">{b.date}（{HOURS[lang]}）</td></tr>
                {b.large > 0 && <tr><th scope="row">{SIZE_LABEL.large[lang]}</th><td className="us">{b.large}</td></tr>}
                {b.small > 0 && <tr><th scope="row">{SIZE_LABEL.small[lang]}</th><td className="us">{b.small}</td></tr>}
                <tr><th scope="row">{ja ? "出発" : "Start"}</th><td className="us">{b.start}</td></tr>
                <tr><th scope="row">{ja ? "到着" : "Finish"}</th><td className="us">{b.finish}</td></tr>
                <tr><th scope="row">{ja ? "お支払い" : "Paid"}</th><td className="us">{yen(b.total)}</td></tr>
              </tbody>
            </table>
          </div>

          <h2 style={{ marginTop: "2rem" }}>
            <FileSignature size={22} /> {ja ? "次にすること（1つだけ）" : "One thing to do now"}
          </h2>
          <p>
            {ja
              ? "同意書フォームを送ってください。送ると鍵の番号がメールで届きます。"
              : "Send the short consent form. Your lock code arrives by email right after."}
          </p>
          <p>
            <a className="booking-cta" href={CONSENT_FORM_URL} target="_blank" rel="noopener noreferrer">
              <CheckCircle2 size={18} /> {ja ? "同意書フォームを開く" : "Open the consent form"}
            </a>
          </p>
          <p>
            {ja
              ? "当日の朝、自転車の置き場所をメールでお知らせします。"
              : "On the morning of your ride, we email you where your bikes are."}
          </p>
          <p style={{ fontSize: ".9em" }}>
            <a href={b.cancelLink}>{ja ? "キャンセルはこちら（確認メールにも同じリンクがあります）" : "Need to cancel? Use this link (also in your confirmation email)"}</a>
          </p>
        </section>
      )}

      <section className="mini-sec">
        <p className="booking-alt">
          <Mail size={16} /> {ja ? "ご質問・変更・キャンセル：" : "Questions, changes or cancellation: "}
          <a href={SUPPORT_MAILTO}>ravnicaguild@gmail.com</a>
          {ja ? "（当日のお急ぎはお電話 " : " (urgent on the day? call "}
          <a href={PHONE_TEL}>{PHONE}</a>
          {ja ? "、WhatsApp通話可）" : ", WhatsApp call OK)"}
        </p>
      </section>
      <SiteFooter lang={lang} />
    </div>
  );
}
