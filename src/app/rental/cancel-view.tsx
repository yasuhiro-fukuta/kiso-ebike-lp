import { SiteNav, SiteFooter } from "../chrome";
import { CANCEL_POLICY, HOURS, SIZE_LABEL, yen, type Lang } from "../ebike-booking";
import { loadForCancel } from "../../lib/ebike-cancel";
import { PHONE, PHONE_TEL, SUPPORT_MAILTO } from "../site";
import CancelButton from "./cancel-button";

/** Cancel page reached from the link in the confirmation email. Shows the refund the rule gives. */
export async function EbikeCancelView({ lang, b, t }: { lang: Lang; b?: string; t?: string }) {
  const ja = lang === "ja";
  const v = await loadForCancel(b, t);

  return (
    <div className="lp">
      <SiteNav lang={lang} />
      <header className="page-head bk-head">
        <span className="eyebrow">{ja ? "ご予約のキャンセル" : "Cancel your booking"}</span>
        <h1>
          {!v
            ? ja ? "予約が見つかりませんでした。" : "We couldn't find this booking."
            : v.cancelled
              ? ja ? "このご予約はキャンセル済みです。" : "This booking is already cancelled."
              : ja ? "このご予約をキャンセルしますか？" : "Cancel this booking?"}
        </h1>
        {!v && (
          <p>
            {ja
              ? "確認メールのリンクから開いてください。うまくいかない場合は確認メールにご返信ください。"
              : "Please open this page from the link in your confirmation email, or reply to that email."}
          </p>
        )}
      </header>

      {v && (
        <section className="bk-sec">
          <div className="lb-table-wrap">
            <table className="lb-table lb-compare">
              <tbody>
                <tr><th scope="row">{ja ? "日付" : "Date"}</th><td className="us">{v.date}（{HOURS[lang]}）</td></tr>
                {v.large > 0 && <tr><th scope="row">{SIZE_LABEL.large[lang]}</th><td className="us">{v.large}</td></tr>}
                {v.small > 0 && <tr><th scope="row">{SIZE_LABEL.small[lang]}</th><td className="us">{v.small}</td></tr>}
                <tr><th scope="row">{ja ? "出発 → 到着" : "Start → Finish"}</th><td className="us">{v.start} → {v.finish}</td></tr>
                <tr><th scope="row">{ja ? "お支払い" : "Paid"}</th><td className="us">{yen(v.paid)}</td></tr>
                {!v.cancelled && (
                  <tr>
                    <th scope="row">{ja ? "返金額" : "Refund"}</th>
                    <td className="us">
                      <strong>{yen(v.refundAmount)}</strong>
                      {" "}
                      {v.refundRule === "full"
                        ? ja ? "（3日前までのため全額）" : "(full — 3 or more days before)"
                        : v.refundRule === "half"
                          ? ja ? "（2日前〜前日のため半額）" : "(50% — 1–2 days before)"
                          : ja ? "（当日以降のため返金なし）" : "(none — on or after the day)"}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <p style={{ fontSize: ".9em" }}>{CANCEL_POLICY[lang]}</p>
          {!v.cancelled && <CancelButton lang={lang} b={v.paymentIntent} t={t ?? ""} refund={v.refundAmount} />}
        </section>
      )}

      <section className="mini-sec">
        <p className="booking-alt">
          {ja ? "ご質問：" : "Questions: "}
          <a href={SUPPORT_MAILTO}>llcfromscratch@gmail.com</a>
          {ja ? "（お急ぎはお電話 " : " (urgent? call "}
          <a href={PHONE_TEL}>{PHONE}</a>
          {ja ? "、WhatsApp通話可）" : ", WhatsApp call OK)"}
        </p>
      </section>
      <SiteFooter lang={lang} />
    </div>
  );
}
