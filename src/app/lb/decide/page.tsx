import type { Metadata } from "next";
import { decodeReq } from "../../../lib/lb-request";
import { lbAdminOk } from "../../../lib/lb-accept";
import DecideButtons from "../../decide-buttons";
export const metadata: Metadata = { title: "荷物運び依頼の承認（社内）", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<{ r?: string; k?: string }> }) {
  const { r, k } = await searchParams;
  const req = decodeReq(r);
  if (!req || !r || !lbAdminOk(r, k)) return <main style={{ padding: 40 }}>このリンクは使えません（【受諾用】メールのリンクから開いてください）。</main>;
  return (
    <div className="lp">
      <header className="page-head bk-head">
        <span className="eyebrow">社内用（お客様に送らない）</span>
        <h1>荷物運び依頼 {req.id}</h1>
        <p>承認するとプログラムが全日分の空きを確かめ直し、支払いリンクと期限をお客様へメールします。お断りもメールで送ります。料金は承認のときにプログラムが計算します。</p>
      </header>
      <section className="bk-sec">
        <div className="bk-card">
          <dl className="bk-sum">
            <dt>お名前</dt><dd>{req.name}</dd>
            <dt>メール</dt><dd>{req.email ?? "（なし：手で返信してください）"}</dd>
            <dt>個数</dt><dd>{req.bags}個</dd>
            {req.legs.map((l, i) => (
              <span key={i} style={{ display: "contents" }}>
                <dt>{req.legs.length > 1 ? `${i + 1}日目` : "区間"}</dt>
                <dd>{l.date} {l.from} → {l.to}</dd>
              </span>
            ))}
          </dl>
          <DecideButtons api="/api/lb-decide" code={r} k={k!} hasEmail={!!req.email} />
        </div>
      </section>
    </div>
  );
}
