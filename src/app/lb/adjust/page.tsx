import type { Metadata } from "next";
import { decodeReq } from "../../../lib/lb-request";
import { lbAdminOk } from "../../../lib/lb-accept";
import { FORM_POINTS } from "../../luggage-bus";
import LbAdjustForm from "../lb-adjust-form";
export const metadata: Metadata = { title: "荷物運び依頼の変更（社内）", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";
export default async function Page({ searchParams }: { searchParams: Promise<{ r?: string; k?: string }> }) {
  const { r, k } = await searchParams;
  const req = decodeReq(r);
  if (!req || !r || !lbAdminOk(r, k)) return <main style={{ padding: 40 }}>このリンクは使えません（【受諾用】メールのリンクから開いてください）。</main>;
  const points = FORM_POINTS.map((p) => p.ja);
  return <LbAdjustForm code={r} k={k!} init={req} points={points} />;
}
