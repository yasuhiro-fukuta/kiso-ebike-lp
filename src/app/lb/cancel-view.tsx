import { LbNav, LbFooter } from "./lb-chrome";
import { LbCancelForm } from "./cancel-form";

export function CancelView({ lang }: { lang: "en" | "ja" }) {
  const ja = lang === "ja";
  return (
    <div className="lp lbx lbx-page">
      <LbNav lang={lang} />
      <header className="lbx-page-head">
        <h1>{ja ? "キャンセルの依頼" : "Cancel a booking"}</h1>
        <p>{ja ? "日付とお名前を入れて、メールで送るだけです。" : "Enter the date and your name, then send it by email."}</p>
      </header>
      <main className="lbx-page-body">
        <LbCancelForm lang={lang} />
      </main>
      <LbFooter lang={lang} />
    </div>
  );
}
