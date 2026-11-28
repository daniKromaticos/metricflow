import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          // App interna: nadie la incrusta en un iframe (clickjacking en el login).
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
      {
        // La URL lleva el token del correo: que nunca salga en un Referer.
        source: "/confirmar",
        headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
      },
    ];
  },
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
