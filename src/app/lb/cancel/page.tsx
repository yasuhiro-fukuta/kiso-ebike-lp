import type { Metadata } from "next";
import { CancelView } from "../cancel-view";

export const metadata: Metadata = {
  title: "Cancel a booking — Luggage Bus Nakasendo",
  alternates: { canonical: "/cancel", languages: { en: "/cancel", ja: "/ja/cancel" } },
};

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  return <CancelView lang="en" paid={q.b ? { b: q.b, t: q.t } : undefined} init={{ id: q.id, date: q.date, name: q.name, route: q.route, bags: q.bags }} />;
}
