import type { Metadata } from "next";
import { GuidePayView } from "../../../guided/guide-pay-view";
export const metadata: Metadata = { robots: { index: false } };
export const dynamic = "force-dynamic";
export default async function Page({ searchParams }: { searchParams: Promise<{ r?: string; s?: string }> }) {
  const { r, s } = await searchParams;
  return <GuidePayView lang="ja" r={r} s={s} />;
}
