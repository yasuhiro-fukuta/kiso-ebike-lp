import type { Metadata } from "next";
import GuideCancelForm from "../../../guided/guide-cancel-form";
export const metadata: Metadata = { title: "ガイドツアーのキャンセル依頼 | キソライド", robots: { index: false } };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  return <GuideCancelForm lang="ja" init={{ id: q.id ?? "", date: q.date ?? "", name: q.name ?? "", tour: q.tour ?? "" }} />;
}
