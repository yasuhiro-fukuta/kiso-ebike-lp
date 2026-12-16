import type { Metadata } from "next";
import { decodeGuide } from "../../../lib/guide-request";
import { adminSigOk } from "../../../lib/guide-server";
import { tourOf, priceText } from "../../guide-booking";
import DecideButtons from "../../decide-buttons";
export const metadata: Metadata = { title: "ガイド依頼の承認（社内）", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<{ r?: string; k?: string }> }) {
  const { r, k } = await searchParams;
  const req = decodeGuide(r);
  if (!req || !r || !adminSigOk(r, k)) return <main style={{ padding: 40 }}>このリンクは使えません（【受諾用】メールのリンクから開いてください）。</main>;
  const t = tourOf(req.tour)!;
  return (
    <div className="lp">
      <header className="page-head bk-head">
        <span className="eyebrow">社内用（お客様に送らない）</span>
        <h1>ガイド依頼 {req.id}</h1>
        <p>承認するとプログラムが空きを確かめ直し、支払いリンクと期限をお客様へメールします。お断りもメールで送ります。</p>
      </header>
      <section className="bk-sec">
        <div className="bk-card">
          <dl className="bk-sum">
            <dt>ツアー</dt><dd>{t.name.ja}</dd>
            <dt>日付</dt><dd>{req.date}</dd>
            <dt>人数</dt><dd>{req.riders}名</dd>
            <dt>お名前</dt><dd>{req.name}</dd>
            <dt>メール</dt><dd>{req.email ?? "（なし：手で返信してください）"}</dd>
            {req.stay && (<><dt>宿</dt><dd>{req.stay}</dd></>)}
            {req.note && (<><dt>連絡事項</dt><dd>{req.note}</dd></>)}
            <dt>請求額</dt><dd>{priceText(t, req.riders, "ja")}</dd>
          </dl>
          <DecideButtons api="/api/guide-decide" code={r} k={k!} hasEmail={!!req.email} />
        </div>
      </section>
    </div>
  );
}
