import type { Metadata } from "next";
import GuideCancelForm from "../../../guided/guide-cancel-form";
import { GuidePaidCancelView } from "../../../guided/guide-paid-cancel-view";
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "ガイドツアーのキャンセル依頼 | キソライド", robots: { index: false } };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  if (q.b) return <GuidePaidCancelView lang="ja" b={q.b} t={q.t} />;
  return <GuideCancelForm lang="ja" init={{ id: q.id ?? "", date: q.date ?? "", name: q.name ?? "", tour: q.tour ?? "" }} />;
}
