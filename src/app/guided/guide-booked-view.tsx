import { headers } from "next/headers";
import { SiteNav, SiteFooter } from "../chrome";
import { tourOf } from "../guide-booking";
import { yen, type Lang } from "../ebike-booking";
import { afterPaidGuide } from "../../lib/after-paid";
import { lastGuideMailError } from "../../lib/guide-confirm";

/** After Stripe: show the confirmed booking and send the confirmation email the first time. */
export async function GuideBookedView({ lang, sessionId }: { lang: Lang; sessionId?: string }) {
  const host = ((await headers()).get("host") ?? "").toLowerCase();
  const { g, mail } = await afterPaidGuide(sessionId, host);
  const l: Lang = g?.lang ?? lang;
  const ja = l === "ja";
  const t = g ? tourOf(g.tour) : null;
  return (
    <div className="lp">
      <SiteNav lang={l} />
      <header className="page-head bk-head">
        <h1>{g ? (ja ? "ガイドツアーの予約が確定しました。" : "Your guided tour is booked.") : ja ? "お支払いを確認できませんでした。" : "We couldn't confirm the payment."}</h1>
        <p>
          {g
            ? (mail === "sent" || mail === "already"
                ? ja ? `確認メールを ${g.email} にお送りしました。` : `A confirmation email is on its way to ${g.email}.`
                : ja ? "確認メールを送れませんでした。このページを保存してください（内容はこちらでも記録しています）。" : "We couldn't send the confirmation email. Please keep this page (we have your booking on record).")
              + (ja ? " 当日の朝、集合場所と時間をメールでお知らせします。" : " On the morning of the tour we email you where and when to meet.")
            : ja ? "少し待ってから再読み込みしてください。" : "Please reload in a moment."}
        </p>
        {!host.includes("nakasendo-ebike.com") && lastGuideMailError && <p className="bk-note">［テスト環境のみ］{lastGuideMailError}</p>}
      </header>
      {g && (
        <section className="bk-sec">
          <div className="bk-card">
            <div className="lb-table-wrap"><table className="lb-table lb-compare">
              <tbody>
                <tr><th>{ja ? "受付番号" : "Request no."}</th><td>{g.reqId}</td></tr>
                <tr><th>{ja ? "ツアー" : "Tour"}</th><td>{t?.name[l] ?? g.tour}</td></tr>
                <tr><th>{ja ? "日付" : "Date"}</th><td>{g.date}</td></tr>
                <tr><th>{ja ? "人数" : "Riders"}</th><td>{g.riders}</td></tr>
                <tr><th>{ja ? "お支払い" : "Paid"}</th><td>{yen(g.total)}</td></tr>
              </tbody>
            </table></div>
            <p className="bk-note">
              <a href={g.cancelLink}>{ja ? "キャンセルの依頼はこちら（確認メールにも同じリンクがあります）" : "Request a cancellation (same link in your confirmation email)"}</a>
            </p>
          </div>
        </section>
      )}
      <SiteFooter lang={l} />
    </div>
  );
}
