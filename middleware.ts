import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import {
  defaultLanguage,
  isValidLanguage,
  languageCodes,
} from "@/lib/i18n/config";
import logger from "@/lib/logger";

async function getLocale(request: NextRequest) {
  const acceptLanguage = request.headers.get("accept-language");
  const browserLang = acceptLanguage?.split(",")?.[0].split("-")?.[0];
  return browserLang && isValidLanguage(browserLang)
    ? browserLang
    : defaultLanguage;
}

export async function middleware(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  const response = NextResponse.next();

  const forwardedFor = request.headers.get("x-forwarded-for");
  const realIp = request.headers.get("x-real-ip");

  const clientIp =
    (forwardedFor ? forwardedFor.split(",")[0].trim() : null) ||
    realIp ||
    request.headers.get("x-client-ip") ||
    "unknown";

  if (process.env.NODE_ENV === "development") {
    logger.info({
      method: request.method,
      url: request.url,
      pathname,
      ip: clientIp,
      userAgent: request.headers.get("user-agent"),
    });
  }

  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("X-XSS-Protection", "1; mode=block");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  response.headers.set(
    "Strict-Transport-Security",
    "max-age=31536000; includeSubDomains",
  );

  response.headers.set("Vary", "Accept-Encoding");
  const scriptSrc =
    "'self' 'unsafe-inline' 'unsafe-eval' https://www.googletagmanager.com https://www.clarity.ms";
  response.headers.set(
    "Content-Security-Policy",
    `default-src 'self'; script-src ${scriptSrc}; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: https:; connect-src 'self' https://www.google-analytics.com https://www.googletagmanager.com https://clarity.ms ws: wss:; frame-src 'self' https:; object-src 'none';`,
  );
  response.headers.set(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=(), payment=()",
  );

  if (
    pathname.startsWith("/api") ||
    pathname.startsWith("/og-preview") ||
    pathname === "/sitemap.xml" ||
    pathname === "/robots.txt" ||
    pathname === "/llms.txt" ||
    pathname === "/llms-full.txt" ||
    pathname === "/feed.xml" ||
    pathname.startsWith("/.well-known")
  ) {
    // /api routes set their OWN Cache-Control (no-store for the dynamic
    // ones) — a blanket public max-age here used to override the route's
    // no-store and browsers served minutes-old highscore boards, hiding a
    // just-submitted score from its own author
    if (!pathname.startsWith("/api")) {
      response.headers.set("Cache-Control", "public, max-age=86400");
    }
    return response;
  }

  if (pathname === "/") {
    const locale = await getLocale(request);
    return NextResponse.redirect(new URL(`/${locale}`, request.url));
  }

  const langPattern = languageCodes.join("|");
  const langMatch = pathname.match(new RegExp(`^/(${langPattern})(?:/|$)`));
  if (langMatch) {
    response.headers.set("Content-Language", langMatch[1]);
    response.headers.set(
      "Cache-Control",
      "public, max-age=3600, must-revalidate",
    );
    return response;
  }

  const locale = await getLocale(request);
  request.nextUrl.pathname = `/${locale}${pathname}`;
  return NextResponse.redirect(request.nextUrl);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon\\.ico|icon\\.png|icon\\.svg|apple-icon\\.png|manifest\\.json|web-app-manifest-.*\\.png|sw\\.js|workbox-.*\\.js|files/|icons/|images/|sitemap\\.xml|robots\\.txt|llms\\.txt|llms-full\\.txt|feed\\.xml|\\.well-known).*)",
  ],
};
