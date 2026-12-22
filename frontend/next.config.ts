import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Next's own round button lay over the Reel maker's Play button
  devIndicators: false,
  // Pages from the first version, now removed — old links land on the OTT Desk.
  async redirects() {
    return ['/movies', '/create', '/discover', '/projects/:id*'].map(source => ({ source, destination: '/ott', permanent: false }));
  },
};

export default nextConfig;
