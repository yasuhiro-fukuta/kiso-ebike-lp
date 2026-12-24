import { SiteNav, SiteFooter } from "../chrome";
import type { Lang } from "../ebike-booking";
import { PaidCancelBox } from "../paid-cancel-box";

/** Guided tour, paid: cancel from the confirmation-email link, refund by the policy right away. */
export function GuidePaidCancelView({ lang, b, t }: { lang: Lang; b?: string; t?: string }) {
  const ja = lang === "ja";
  return (
    <div className="lp">
      <SiteNav lang={lang} />
      <header className="page-head bk-head">
        <span className="eyebrow">{ja ? "ご予約のキャンセル" : "Cancel your booking"}</span>
        <h1>{ja ? "ガイドツアーのキャンセル" : "Cancel a guided tour"}</h1>
      </header>
      <section className="bk-sec">
        <PaidCancelBox kind="guide" lang={lang} b={b} t={t} />
      </section>
      <SiteFooter lang={lang} />
    </div>
  );
}
