import type { Metadata } from "next";
import EbikeBookForm from "../ebike-book-form";

export const metadata: Metadata = {
  title: "Book your e-bikes — live availability, pay online | Kiso Ride",
  description:
    "See which e-bikes are free on your date, book and pay in one go. Confirmation by email — no messaging back and forth.",
  alternates: { languages: { en: "/rental/book", ja: "/ja/rental/book" } },
};

export default function Page() {
  return <EbikeBookForm lang="en" />;
}
