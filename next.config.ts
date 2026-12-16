import type { NextConfig } from "next";

// GitHub Pages serves the site under /nisarg-website; hosts that serve it from the
// root (Netlify) set BASE_PATH="" — see netlify.toml.
const basePath = process.env.BASE_PATH ?? "/nisarg-website";

const nextConfig: NextConfig = {
  output: 'export',
  basePath,
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
