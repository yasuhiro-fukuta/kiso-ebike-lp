import Link from "next/link";
import { SiteNav, SiteFooter } from "../chrome";
import { stripe } from "../../lib/ebike-stock";
import { tourOf } from "../guide-booking";
import { yen, type Lang } from "../ebike-booking";

/** After Stripe: show the confirmed booking (read from the Checkout Session). */
export async function GuideBookedView({ lang, sessionId }: { lang: Lang; sessionId?: string }) {
  const ja = lang === "ja";
  const key = process.env.STRIPE_SECRET_KEY;
  let s: { payment_status?: string; amount_total?: number; metadata?: Record<string, string> } | null = null;
  if (key && sessionId && /^cs_[A-Za-z0-9_]+$/.test(sessionId)) s = await stripe(`/checkout/sessions/${sessionId}`, key).catch(() => null);
  const m = s?.metadata ?? {};
  const paid = s?.payment_status === "paid" && m.service === "guide_tour";
  const t = tourOf(m.tour);
  return (
    <div className="lp">
      <SiteNav lang={lang} />
      <header className="page-head bk-head">
        <h1>{paid ? (ja ? "ガイドツアーの予約が確定しました。" : "Your guided tour is booked.") : ja ? "お支払いを確認できませんでした。" : "We couldn't confirm the payment."}</h1>
        <p>
          {paid
            ? ja ? "当日の朝、集合場所と時間をメールでお知らせします。" : "On the morning of the tour we email you where and when to meet."
            : ja ? "少し待ってから再読み込みしてください。" : "Please reload in a moment."}
        </p>
      </header>
      {paid && (
        <section className="bk-sec">
          <div className="bk-card">
            <div className="lb-table-wrap"><table className="lb-table lb-compare">
              <tbody>
                <tr><th>{ja ? "受付番号" : "Request no."}</th><td>{m.req_id}</td></tr>
                <tr><th>{ja ? "ツアー" : "Tour"}</th><td>{t?.name[lang] ?? m.tour}</td></tr>
                <tr><th>{ja ? "日付" : "Date"}</th><td>{m.date}</td></tr>
                <tr><th>{ja ? "人数" : "Riders"}</th><td>{m.riders}</td></tr>
                <tr><th>{ja ? "お支払い" : "Paid"}</th><td>{yen(s?.amount_total ?? 0)}</td></tr>
              </tbody>
            </table></div>
            <p className="bk-note">
              <Link href={ja ? "/ja/guided/cancel" : "/guided/cancel"}>{ja ? "キャンセルの依頼はこちら" : "Request a cancellation"}</Link>
            </p>
          </div>
        </section>
      )}
      <SiteFooter lang={lang} />
    </div>
  );
}
