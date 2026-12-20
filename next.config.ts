import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  reactStrictMode: true,
  poweredByHeader: false,
  images: {
    // The optimiser only ever resizes our own photographs.
    localPatterns: [{ pathname: "/media/**" }, { pathname: "/library/**" }, { pathname: "/_next/static/media/**" }],
    remotePatterns: [],
    dangerouslyAllowSVG: false,
    formats: ["image/avif", "image/webp"],
    deviceSizes: [390, 480, 768, 1024, 1280, 1536, 1920, 2400],
    imageSizes: [96, 160, 256, 384, 600, 900],
  },
  // Titles and descriptions always go out in the head. Next.js would otherwise
  // send them late to anything it does not know is a crawler, and some readers
  // of link previews and audits then report a page with no description.
  htmlLimitedBots: /.*/,
  experimental: {
    optimizePackageImports: ["motion"],
    // The stylesheet travels inside the page: one less round trip before
    // anything can be drawn. On a real slow connection that is a second
    // sooner. Lighthouse's default simulated mode does not see it and scores
    // it slightly lower; measure with --throttling-method=devtools.
    inlineCss: true,
  },
};

export default nextConfig;
