import type { Metadata } from "next";
import GuideBookForm from "../guide-book-form";

export const metadata: Metadata = {
  title: "Request a guided tour | Kiso Ride",
  alternates: { languages: { en: "/guided/book", ja: "/ja/guided/book" } },
};

export default function Page() {
  return <GuideBookForm lang="en" />;
}
