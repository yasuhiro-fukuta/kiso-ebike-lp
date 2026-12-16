import type { Metadata } from "next";
import { PayView } from "../../pay-view";

export const metadata: Metadata = { robots: { index: false } };
export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<{ r?: string; s?: string }> }) {
  const { r, s } = await searchParams;
  return <PayView lang="ja" r={r} s={s} />;
}
