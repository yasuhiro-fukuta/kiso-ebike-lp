import type { Metadata } from "next";
import GuideCancelForm from "../guide-cancel-form";
import { GuidePaidCancelView } from "../guide-paid-cancel-view";
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Cancel a guided tour | Kiso Ride", robots: { index: false } };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  if (q.b) return <GuidePaidCancelView lang="en" b={q.b} t={q.t} />;
  return <GuideCancelForm lang="en" init={{ id: q.id ?? "", date: q.date ?? "", name: q.name ?? "", tour: q.tour ?? "" }} />;
}
