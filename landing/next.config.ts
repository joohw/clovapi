import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

const DEV_REDIRECT_ROUTES: Array<[string, string]> = [
  ["/", "/zh-CN"],
  ["/about", "/zh-CN/about"],
  ["/privacy", "/zh-CN/privacy"],
  ["/docs", "/zh-CN"],
  ["/docs/:path*", "/zh-CN"],
  ["/pricing", "/zh-CN"],
  ["/models", "/zh-CN"],
  ["/console", "/zh-CN"],
  ["/console/:path*", "/zh-CN"],
  ["/personal", "/zh-CN"],
  ["/apikeys", "/zh-CN"],
  ["/token", "/zh-CN"],
  ["/dashboard", "/zh-CN"],
  ["/dashboard/:path*", "/zh-CN"],
  ["/blog", "/zh-CN/blog"],
  ["/blog/:path*", "/zh-CN/blog/:path*"],
  ["/guides", "/zh-CN/blog"],
  ["/guides/:path*", "/zh-CN/blog/:path*"],
  ["/skill", "/zh-CN/skill"],
  ["/en/docs", "/en"],
  ["/en/docs/:path*", "/en"],
  ["/en/models", "/en"],
  ["/en/console", "/en"],
  ["/en/console/:path*", "/en"],
  ["/zh-CN/docs", "/zh-CN"],
  ["/zh-CN/docs/:path*", "/zh-CN"],
  ["/zh-CN/models", "/zh-CN"],
  ["/zh-CN/console", "/zh-CN"],
  ["/zh-CN/console/:path*", "/zh-CN"],
];

export default function createNextConfig(phase: string): NextConfig {
  const isDev = phase === PHASE_DEVELOPMENT_SERVER;

  return {
    allowedDevOrigins: ["127.0.0.1"],
    distDir: process.env.CLOVAPI_NEXT_DIST_DIR || ".next",
    output: "export",
    skipTrailingSlashRedirect: true,
    ...(isDev
      ? {
          async redirects() {
            // Mirror public/_redirects in `next dev` (ignored during static export).
            return DEV_REDIRECT_ROUTES.map(([source, destination]) => ({
              source,
              destination,
              permanent: false,
            }));
          },
        }
      : {}),
  };
}
