import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

const config = {
  output: "export",
  generateBuildId: () => process.env.RENDER_GIT_COMMIT || null,
  trailingSlash: true,
  env: { NEXT_PUBLIC_STATIC_DESIGN: "true" },
  images: { unoptimized: true },
  outputFileTracingRoot: path.resolve(here, "../../.."),
  experimental: { cpus: 2, externalDir: true },
  webpack(config) {
    Object.assign(config.resolve.alias, {
      "@/lib/review-store$": path.join(here, "store.jsx"),
      "@": path.resolve(here, "../src"),
      "next/link$": path.join(here, "link.jsx"),
      "next/image$": path.join(here, "image.jsx"),
      "next/navigation$": path.join(here, "navigation.js"),
    });
    return config;
  },
};
export default config;
