import type { Metadata } from "next";
import { EbikeCancelView } from "../cancel-view";

export const metadata: Metadata = { robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<{ b?: string; t?: string }> }) {
  const { b, t } = await searchParams;
  return <EbikeCancelView lang="en" b={b} t={t} />;
}
