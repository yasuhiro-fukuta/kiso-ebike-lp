import type { Metadata } from "next";
import GuideBookForm from "../../../guided/guide-book-form";

export const metadata: Metadata = {
  title: "ガイドツアーの依頼 | キソライド",
  alternates: { languages: { en: "/guided/book", ja: "/ja/guided/book" } },
};

export default function Page() {
  return <GuideBookForm lang="ja" />;
}
