import type { Metadata } from "next";
import { SiteNav, SiteFooter } from "../chrome";
import ContactView from "./contact-view";
export const metadata: Metadata = { title: "Contact by email | Beyond Nakasendo", alternates: { canonical: "/contact" } };
export default async function Page({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  const { t } = await searchParams;
  return (
    <>
      <SiteNav lang="en" />
      <ContactView lang="en" text={(t ?? "").slice(0, 2000)} />
      <SiteFooter lang="en" />
    </>
  );
}
