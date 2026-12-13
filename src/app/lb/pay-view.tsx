import { LbNav, LbFooter } from "./lb-chrome";
import { decodeReq, yenText, LB_MAIL } from "../../lib/lb-request";
import { reqSigOk, alreadyPaid } from "../../lib/lb-sign";
import { checkReq } from "../../lib/lb-check";
import { ARRIVE_BY } from "../luggage-bus";
import { LbPayButton } from "./pay-button";

type Lang = "en" | "ja";

/** The page our acceptance mail links to: the guest checks the details and pays (Stripe). */
export async function PayView({ lang, r, s }: { lang: Lang; r?: string; s?: string }) {
  const req = decodeReq(r);
  const ok = !!req && !!r && reqSigOk(r, s);
  const l: Lang = req?.lang ?? lang;
  const ja = l === "ja";
  const key = process.env.STRIPE_SECRET_KEY;
  const paid = ok && key ? await alreadyPaid(key, req!.id).catch(() => false) : false;
  const check = ok && !paid ? await checkReq(req!, key).catch(() => null) : null;

  let head: string;
  let note: string | null = null;
  if (!ok) {
    head = ja ? "このリンクは使えません。" : "This link isn't valid.";
    note = ja
      ? `お手数ですが、届いたメールのリンクをもう一度開くか、${LB_MAIL} までご連絡ください。`
      : `Please open the link in our email again, or write to ${LB_MAIL}.`;
  } else if (paid) {
    head = ja ? "このご予約はお支払い済みです。" : "This booking is already paid.";
  } else if (!check) {
    head = ja ? "いま確認できませんでした。" : "We couldn't check this right now.";
    note = ja ? "少し待ってから、もう一度このページを開いてください。" : "Please open this page again in a moment.";
  } else if (!check.ok) {
    head = ja ? "この日はお受けできなくなりました。" : "We can no longer take this date.";
    note = `${check.message} ${ja ? `${LB_MAIL} までご連絡ください。` : `Please write to ${LB_MAIL}.`}`;
  } else {
    head = ja ? "内容を確かめて、お支払いください。" : "Check the details and pay.";
    note = ja ? "お支払いの時点で予約が確定します。" : "Your booking is confirmed when you pay.";
  }
  const q = check && check.ok ? check.q : null;

  return (
    <div className="lp lbx lbx-page">
      <LbNav lang={l} />
      <header className="lbx-page-head">
        <h1>{head}</h1>
        {note && <p>{note}</p>}
      </header>
      {req && ok && (
        <main className="lbx-page-body">
          <div className="lb-table-wrap">
            <table className="lb-table lb-compare">
              <tbody>
                <tr><th scope="row">{ja ? "受付番号" : "Request no."}</th><td className="us">{req.id}</td></tr>
                <tr><th scope="row">{ja ? "日付" : "Date"}</th><td className="us">{req.date}</td></tr>
                <tr><th scope="row">{ja ? "預ける" : "Drop off"}</th><td className="us">{req.from}{req.fromPlace ? `（${req.fromPlace}）` : ""}</td></tr>
                <tr><th scope="row">{ja ? "受け取る" : "Collect"}</th><td className="us">{req.to}{req.toPlace ? `（${req.toPlace}）` : ""}</td></tr>
                <tr><th scope="row">{ja ? "個数" : "Bags"}</th><td className="us">{req.bags}</td></tr>
                <tr><th scope="row">{ja ? "氏名" : "Name"}</th><td className="us">{req.name}</td></tr>
                {q && (
                  <tr>
                    <th scope="row">{ja ? "届く時刻" : "Arrives"}</th>
                    <td className="us">
                      {q.nextDay ? (ja ? `翌日の${ARRIVE_BY}まで` : `By ${ARRIVE_BY} the next day`) : ja ? `当日の${ARRIVE_BY}まで` : `By ${ARRIVE_BY} the same day`}
                    </td>
                  </tr>
                )}
                {q && (
                  <tr>
                    <th scope="row">{ja ? "お支払い" : "Price"}</th>
                    <td className="us">
                      <strong>{yenText(q.total)}</strong>
                      {q.list > q.total && <> <s>{yenText(q.list)}</s>{ja ? "（オープンキャンペーン価格）" : " (opening campaign price)"}</>}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {q && r && s && <LbPayButton lang={l} r={r} s={s} total={q.total} />}
        </main>
      )}
      <LbFooter lang={l} />
    </div>
  );
}
