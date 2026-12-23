import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@slotsync/shared'],
  poweredByHeader: false,
};

export default nextConfig;

