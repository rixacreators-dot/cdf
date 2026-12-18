/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  serverExternalPackages: ['@node-rs/argon2', '@prisma/client'],
  outputFileTracingIncludes: {
    '/api/**': [
      './node_modules/@node-rs/**/*',
      './node_modules/.prisma/client/**/*',
      './node_modules/@prisma/client/**/*',
    ],
    '/*': [
      './node_modules/@node-rs/**/*',
      './node_modules/.prisma/client/**/*',
    ],
  },
  async headers() {
    // Large static media (the 8MB atelier video in particular) would otherwise
    // be revalidated on every visit with Vercel's default max-age=0.
    const mediaCache = [
      {
        key: 'Cache-Control',
        value: 'public, max-age=86400, stale-while-revalidate=604800',
      },
    ];
    return [
      { source: '/videos/:path*', headers: mediaCache },
      { source: '/images/:path*', headers: mediaCache },
    ];
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'res.cloudinary.com',
      },
      {
        protocol: 'https',
        hostname: '**.r2.cloudflarestorage.com',
      },
    ],
  },
};

export default nextConfig;
