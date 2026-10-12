import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/lib/auth/cookie-name";

const PUBLIC_PATHS = ["/login", "/register", "/robots.txt"];

/**
 * 楽観的チェックのみ（Cookie の有無）。実際の認証・認可はページ／アクション側の requireUser() で行う。
 * 全レスポンスに noindex を付ける（5. 公開範囲）。
 */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isPublic = PUBLIC_PATHS.includes(pathname);
  const hasSession = request.cookies.has(SESSION_COOKIE);

  if (!isPublic && !hasSession) {
    const res = NextResponse.redirect(new URL("/login", request.url));
    res.headers.set("X-Robots-Tag", "noindex, nofollow");
    return res;
  }

  const res = NextResponse.next();
  res.headers.set("X-Robots-Tag", "noindex, nofollow");
  return res;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
