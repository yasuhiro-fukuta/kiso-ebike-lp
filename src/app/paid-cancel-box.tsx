import { yen, type Lang } from "./ebike-booking";
import { loadPaidForCancel, type PaidKind } from "../lib/paid-cancel";
import { CANCEL_POLICY } from "./luggage-bus";
import { GUIDE_CANCEL_POLICY, tourOf } from "./guide-booking";
import PaidCancelButton from "./paid-cancel-button";

/** The middle of the cancel page for a PAID luggage-bus / guided-tour booking (opened from the confirmation email). */
export async function PaidCancelBox({ kind, lang, b, t }: { kind: PaidKind; lang: Lang; b?: string; t?: string }) {
  const ja = lang === "ja";
  const v = await loadPaidForCancel(kind, b, t);
  if (!v)
    return (
      <div className="lb-req-card">
        <p><strong>{ja ? "予約が見つかりませんでした。" : "We couldn't find this booking."}</strong></p>
        <p>{ja ? "確認メールのリンクから開いてください。うまくいかない場合は確認メールにご返信ください。" : "Please open this page from the link in your confirmation email, or reply to that email."}</p>
      </div>
    );
  const policy = kind === "lb" ? CANCEL_POLICY[lang] : GUIDE_CANCEL_POLICY[lang];
  const what = kind === "lb" ? v.what : tourOf(v.what)?.name[lang] ?? v.what;
  const ruleText =
    v.refundRule === "full"
      ? ja ? "（全額）" : "(full)"
      : v.refundRule === "half"
        ? ja ? "（半額）" : "(50%)"
        : ja ? "（規定により返金なし）" : "(none, by the policy)";
  return (
    <div className="lb-req-card">
      <p><strong>{v.cancelled ? (ja ? "このご予約はキャンセル済みです。" : "This booking is already cancelled.") : ja ? "このご予約をキャンセルしますか？" : "Cancel this booking?"}</strong></p>
      <div className="lb-table-wrap">
        <table className="lb-table lb-compare">
          <tbody>
            <tr><th scope="row">{ja ? "受付番号" : "Request no."}</th><td className="us">{v.reqId}</td></tr>
            <tr><th scope="row">{ja ? "日付" : "Date"}</th><td className="us">{v.date}</td></tr>
            <tr><th scope="row">{kind === "lb" ? (ja ? "区間" : "Route") : ja ? "ツアー" : "Tour"}</th><td className="us">{what}</td></tr>
            <tr><th scope="row">{kind === "lb" ? (ja ? "荷物" : "Bags") : ja ? "人数" : "Riders"}</th><td className="us">{v.qty}</td></tr>
            <tr><th scope="row">{ja ? "お支払い" : "Paid"}</th><td className="us">{yen(v.paid)}</td></tr>
            {!v.cancelled && (
              <tr><th scope="row">{ja ? "返金額" : "Refund"}</th><td className="us"><strong>{yen(v.refundAmount)}</strong> {ruleText}</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <p style={{ fontSize: ".9em" }}>{policy}</p>
      {!v.cancelled && <PaidCancelButton kind={kind} lang={lang} b={v.paymentIntent} t={t ?? ""} refund={v.refundAmount} />}
    </div>
  );
}
