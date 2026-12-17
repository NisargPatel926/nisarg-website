import type { NextConfig } from "next";

// GitHub Pages serves the site under /nisarg-website; hosts that serve it from the
// root (Netlify) set BASE_PATH="" — see netlify.toml.
const basePath = process.env.BASE_PATH ?? "/nisarg-website";

const nextConfig: NextConfig = {
  output: 'export',
  basePath,
  // lets the page build links to files in /public (videos, artwork) under the same base path
  env: {
    NEXT_PUBLIC_BASE_PATH: basePath,
  },
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
