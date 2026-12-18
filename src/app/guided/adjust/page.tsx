import type { Metadata } from "next";
import { decodeGuide } from "../../../lib/guide-request";
import { adminSigOk } from "../../../lib/guide-server";
import GuideAdjustForm from "../guide-adjust-form";
export const metadata: Metadata = { title: "ガイド依頼の変更（社内）", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";
export default async function Page({ searchParams }: { searchParams: Promise<{ r?: string; k?: string }> }) {
  const { r, k } = await searchParams;
  const req = decodeGuide(r);
  if (!req || !r || !adminSigOk(r, k)) return <main style={{ padding: 40 }}>このリンクは使えません（【受諾用】メールのリンクから開いてください）。</main>;
  return <GuideAdjustForm code={r} k={k!} init={req} />;
}
