import type { Metadata } from "next";
import GuideCancelForm from "../guide-cancel-form";
export const metadata: Metadata = { title: "Cancel a guided tour | Kiso Ride", robots: { index: false } };
export default function Page() {
  return <GuideCancelForm lang="en" />;
}
