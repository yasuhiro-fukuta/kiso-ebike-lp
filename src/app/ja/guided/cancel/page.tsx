import type { Metadata } from "next";
import GuideCancelForm from "../../../guided/guide-cancel-form";
export const metadata: Metadata = { title: "ガイドツアーのキャンセル依頼 | キソライド", robots: { index: false } };
export default function Page() {
  return <GuideCancelForm lang="ja" />;
}
