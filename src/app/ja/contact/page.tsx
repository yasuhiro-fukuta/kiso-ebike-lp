import type { Metadata } from "next";
import { SiteNav, SiteFooter } from "../../chrome";
import ContactView from "../../contact/contact-view";
export const metadata: Metadata = { title: "メールでお問い合わせ | Beyond Nakasendo", alternates: { canonical: "/ja/contact" } };
export default async function Page({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  const { t } = await searchParams;
  return (
    <>
      <SiteNav lang="ja" />
      <ContactView lang="ja" text={(t ?? "").slice(0, 2000)} />
      <SiteFooter lang="ja" />
    </>
  );
}
