import type { NextConfig } from "next";

const config: NextConfig = {
  output: "standalone",
  async redirects() {
    return [
      { source: "/:category(apps|games|web)", destination: "/en/:category", permanent: false },
      { source: "/:category(apps|games|web)/:slug", destination: "/en/:category/:slug", permanent: false },
    ];
  },
};

export default config;
