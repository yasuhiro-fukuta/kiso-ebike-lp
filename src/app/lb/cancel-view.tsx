import { LbNav, LbFooter } from "./lb-chrome";
import { LbCancelForm, type LbCancelInit } from "./cancel-form";
import { PaidCancelBox } from "../paid-cancel-box";

export function CancelView({ lang, init, paid }: { lang: "en" | "ja"; init?: LbCancelInit; paid?: { b: string; t?: string } }) {
  const ja = lang === "ja";
  return (
    <div className="lp lbx lbx-page">
      <LbNav lang={lang} />
      <header className="lbx-page-head">
        <h1>{paid ? (ja ? "ご予約のキャンセル" : "Cancel your booking") : ja ? "キャンセルの依頼" : "Cancel a booking"}</h1>
        {!paid && <p>{ja ? "日付とお名前を入れて、メールで送るだけです。" : "Enter the date and your name, then send it by email."}</p>}
      </header>
      <main className="lbx-page-body">
        {paid ? <PaidCancelBox kind="lb" lang={lang} b={paid.b} t={paid.t} /> : <LbCancelForm lang={lang} init={init} />}
      </main>
      <LbFooter lang={lang} />
    </div>
  );
}
