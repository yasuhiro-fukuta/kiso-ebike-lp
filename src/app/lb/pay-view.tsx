import { LbNav, LbFooter } from "./lb-chrome";
import { decodeReq, yenText, LB_MAIL, payExpired, payByText } from "../../lib/lb-request";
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
  const expired = ok && payExpired(req!.payBy);
  const paid = ok && key ? await alreadyPaid(key, req!.id).catch(() => false) : false;
  const check = ok && !paid && !expired ? await checkReq(req!, key).catch(() => null) : null;

  let head: string;
  let note: string | null = null;
  if (!ok) {
    head = ja ? "このリンクは使えません。" : "This link isn't valid.";
    note = ja
      ? `お手数ですが、届いたメールのリンクをもう一度開くか、${LB_MAIL} までご連絡ください。`
      : `Please open the link in our email again, or write to ${LB_MAIL}.`;
  } else if (paid) {
    head = ja ? "このご予約はお支払い済みです。" : "This booking is already paid.";
  } else if (expired) {
    head = ja ? "お支払いの期限が過ぎました。" : "The payment deadline has passed.";
    note = ja ? "この枠は自動で外れました。ご希望でしたら、ページから改めてご依頼ください。" : "The space was released. If you'd still like to book, please send a new request.";
  } else if (!check) {
    head = ja ? "いま確認できませんでした。" : "We couldn't check this right now.";
    note = ja ? "少し待ってから、もう一度このページを開いてください。" : "Please open this page again in a moment.";
  } else if (!check.ok) {
    head = ja ? "この日はお受けできなくなりました。" : "We can no longer take this date.";
    note = `${check.message} ${ja ? `${LB_MAIL} までご連絡ください。` : `Please write to ${LB_MAIL}.`}`;
  } else {
    head = ja ? "内容を確かめて、お支払いください。" : "Check the details and pay.";
    note = (ja ? "お支払いの時点で予約が確定します。" : "Your booking is confirmed when you pay.") + (req!.payBy ? ` ${ja ? `期限：${payByText(req!.payBy, "ja")}` : `Please pay ${payByText(req!.payBy, "en")}.`}` : "");
  }
  const c = check && check.ok ? check : null;
  const multi = (req?.legs.length ?? 0) > 1;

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
                <tr><th scope="row">{ja ? "氏名" : "Name"}</th><td className="us">{req.name}</td></tr>
                <tr><th scope="row">{ja ? "個数" : "Bags"}</th><td className="us">{req.bags}</td></tr>
                {req.legs.map((l, i) => {
                  const q = c?.qs[i];
                  return (
                    <tr key={i}>
                      <th scope="row">{multi ? (ja ? `${i + 1}日目 ${l.date}` : `Day ${i + 1}: ${l.date}`) : ja ? `日付 ${l.date}` : `Date ${l.date}`}</th>
                      <td className="us">
                        {l.from}{l.fromPlace ? `（${l.fromPlace}）` : ""} → {l.to}{l.toPlace ? `（${l.toPlace}）` : ""}
                        {q && (
                          <>
                            <br />
                            {q.nextDay ? (ja ? `翌日の${ARRIVE_BY}までに届く` : `Arrives by ${ARRIVE_BY} the next day`) : ja ? `当日の${ARRIVE_BY}までに届く` : `Arrives by ${ARRIVE_BY} the same day`}
                            {" · "}{yenText(q.total)}
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {c && (
                  <tr>
                    <th scope="row">{ja ? "お支払い" : "Price"}</th>
                    <td className="us">
                      <strong>{yenText(c.total)}</strong>
                      {c.list > c.total && <> <s>{yenText(c.list)}</s>{ja ? "（オープンキャンペーン価格）" : " (opening campaign price)"}</>}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {c && r && s && <LbPayButton lang={l} r={r} s={s} total={c.total} />}
        </main>
      )}
      <LbFooter lang={l} />
    </div>
  );
}
