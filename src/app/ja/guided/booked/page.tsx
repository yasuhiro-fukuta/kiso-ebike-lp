import type { Metadata } from "next";
import { GuideBookedView } from "../../../guided/guide-booked-view";
export const metadata: Metadata = { robots: { index: false } };
export const dynamic = "force-dynamic";
export default async function Page({ searchParams }: { searchParams: Promise<{ session_id?: string }> }) {
  const { session_id } = await searchParams;
  return <GuideBookedView lang="ja" sessionId={session_id} />;
}
