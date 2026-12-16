import type { Metadata } from "next";
import { CancelView } from "../cancel-view";

export const metadata: Metadata = {
  title: "Cancel a booking — Luggage Bus Nakasendo",
  alternates: { canonical: "/cancel", languages: { en: "/cancel", ja: "/ja/cancel" } },
};

export default function Page() {
  return <CancelView lang="en" />;
}
