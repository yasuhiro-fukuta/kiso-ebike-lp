import { NextResponse, type NextRequest } from "next/server";

const LB_HOSTS = new Set(["luggagebusnakasendo.com", "www.luggagebusnakasendo.com"]);
const LB_ORIGIN = "https://luggagebusnakasendo.com";
const EBIKE = "https://nakasendo-ebike.com";

export function middleware(req: NextRequest) {
  const host = (req.headers.get("host") ?? "").toLowerCase().split(":")[0];
  const { pathname, search } = req.nextUrl;

  if (LB_HOSTS.has(host)) {
    if (host.startsWith("www.")) {
      return NextResponse.redirect(`${LB_ORIGIN}${pathname}${search}`, 308);
    }
    if (pathname === "/lb" || pathname.startsWith("/lb/")) {
      const rest = pathname.slice(3) || "/";
      return NextResponse.redirect(`${LB_ORIGIN}${rest}${search}`, 308);
    }
    // Pages folded into the FAQ (2026-11-25): send old links there.
    const gone: Record<string, string> = {
      "/prices": "/faq",
      "/how": "/faq",
      "/policy": "/faq",
      "/ja/prices": "/ja/faq",
      "/ja/how": "/ja/faq",
      "/ja/policy": "/ja/faq",
    };
    if (gone[pathname]) return NextResponse.redirect(`${LB_ORIGIN}${gone[pathname]}${search}`, 308);
    // The booking box posts here from the LB domain itself.
    if (pathname === "/api/lb-checkout" || pathname === "/api/lb-request" || pathname === "/api/lb-availability" || pathname === "/api/lb-adjust" || pathname === "/api/lb-decide") return NextResponse.next();
    const map: Record<string, string> = {
      "/": "/lb",
      "/ja": "/lb/ja",
      "/sitemap.xml": "/lb/sitemap.xml",
      "/robots.txt": "/lb/robots.txt",
      "/booked": "/lb/booked",
      "/ja/booked": "/lb/ja/booked",
      "/book": "/lb/book",
      "/ja/book": "/lb/ja/book",
      "/calendar": "/lb/calendar",
      "/ja/calendar": "/lb/ja/calendar",
      "/faq": "/lb/faq",
      "/pay": "/lb/pay",
      "/ja/pay": "/lb/ja/pay",
      "/cancel": "/lb/cancel",
      "/ja/cancel": "/lb/ja/cancel",
      "/adjust": "/lb/adjust",
      "/decide": "/lb/decide",
      "/ja/faq": "/lb/ja/faq",
      "/other-services": "/lb/other-services",
      "/ja/other-services": "/lb/ja/other-services",
    };
    // Guide pages: /guide/... and /ja/guide/... live under /lb.
    const target =
      map[pathname] ??
      (pathname.startsWith("/guide/") || pathname.startsWith("/ja/guide/") ? `/lb${pathname}` : undefined);
    if (target) {
      const url = req.nextUrl.clone();
      url.pathname = target;
      return NextResponse.rewrite(url);
    }
    // Anything else belongs to the main e-bike site.
    return NextResponse.redirect(`${EBIKE}${pathname}${search}`, 307);
  }

  // Production e-bike host: /lb is only for the LB domain (previews keep it for review).
  if ((pathname === "/lb" || pathname.startsWith("/lb/")) && process.env.VERCEL_ENV === "production") {
    const url = req.nextUrl.clone();
    url.pathname = "/404";
    return NextResponse.rewrite(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.png|apple-icon.png|assets/).*)"],
};
