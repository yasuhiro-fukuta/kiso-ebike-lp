import { SiteNav, SiteFooter } from "../chrome";
import { decodeGuide, GUIDE_MAIL, payExpired, payByText } from "../../lib/guide-request";
import { guideSigOk, guidePaid, checkGuide } from "../../lib/guide-server";
import { tourOf } from "../guide-booking";
import { yen, type Lang } from "../ebike-booking";
import GuidePayButton from "./guide-pay-button";

/** The page our acceptance mail links to: the guest checks the details and pays (Stripe). */
export async function GuidePayView({ lang, r, s }: { lang: Lang; r?: string; s?: string }) {
  const req = decodeGuide(r);
  const ok = !!req && !!r && guideSigOk(r, s);
  const l: Lang = req?.lang ?? lang;
  const ja = l === "ja";
  const key = process.env.STRIPE_SECRET_KEY;
  const expired = ok && payExpired(req!.payBy);
  const paid = ok && key ? await guidePaid(key, req!.id).catch(() => false) : false;
  const check = ok && !paid && !expired && key ? await checkGuide(req!, key).catch(() => null) : null;
  const t = req ? tourOf(req.tour) : null;

  let head: string;
  let note: string | null = null;
  if (!ok) {
    head = ja ? "このリンクは使えません。" : "This link isn't valid.";
    note = ja ? `届いたメールのリンクをもう一度開くか、${GUIDE_MAIL} までご連絡ください。` : `Please open the link in our email again, or write to ${GUIDE_MAIL}.`;
  } else if (paid) head = ja ? "このご予約はお支払い済みです。" : "This booking is already paid.";
  else if (expired) {
    head = ja ? "お支払いの期限が過ぎました。" : "The payment deadline has passed.";
    note = ja ? "この枠は自動で外れました。ご希望でしたら、ページから改めてご依頼ください。" : "The slot was released. If you'd still like to go, please send a new request.";
  } else if (false) head = ja ? "このご予約はお支払い済みです。" : "This booking is already paid.";
  else if (!check) {
    head = ja ? "いま確認できませんでした。" : "We couldn't check this right now.";
    note = ja ? "少し待ってから、もう一度このページを開いてください。" : "Please open this page again in a moment.";
  } else if (!check.ok) {
    head = ja ? "この日はお受けできなくなりました。" : "We can no longer take this date.";
    note = `${check.message} ${ja ? `${GUIDE_MAIL} までご連絡ください。` : `Please write to ${GUIDE_MAIL}.`}`;
  } else {
    head = ja ? "内容を確かめて、お支払いください。" : "Check the details and pay.";
    note = (ja ? "お支払いの時点で予約が確定します。" : "Your booking is confirmed when you pay.") + (req!.payBy ? ` ${ja ? `期限：${payByText(req!.payBy, "ja")}` : `Please pay ${payByText(req!.payBy, "en")}.`}` : "");
  }
  const c = check && check.ok ? check : null;

  return (
    <div className="lp">
      <SiteNav lang={l} />
      <header className="page-head bk-head">
        <h1>{head}</h1>
        {note && <p>{note}</p>}
      </header>
      {req && ok && t && (
        <section className="bk-sec">
          <div className="bk-card">
            <div className="lb-table-wrap"><table className="lb-table lb-compare">
              <tbody>
                <tr><th>{ja ? "受付番号" : "Request no."}</th><td>{req.id}</td></tr>
                <tr><th>{ja ? "ツアー" : "Tour"}</th><td>{t.name[l]}</td></tr>
                <tr><th>{ja ? "日付" : "Date"}</th><td>{req.date}</td></tr>
                <tr><th>{ja ? "人数" : "Riders"}</th><td>{req.riders}</td></tr>
                <tr><th>{ja ? "氏名" : "Name"}</th><td>{req.name}</td></tr>
                {c && (
                  <tr>
                    <th>{ja ? "お支払い" : "Price"}</th>
                    <td>
                      <strong>{yen(c.price)}</strong>
                      {c.list && c.list > c.price ? <> <s>{yen(c.list)}</s>{ja ? "（オープンキャンペーン）" : " (opening campaign)"}</> : null}
                    </td>
                  </tr>
                )}
              </tbody>
            </table></div>
            {c && r && s && <GuidePayButton lang={l} r={r} s={s} total={c.price} />}
          </div>
        </section>
      )}
      <SiteFooter lang={l} />
    </div>
  );
}
