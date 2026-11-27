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
  experimental: {
    // Caché del router en el navegador para páginas dinámicas: volver a una pestaña del
    // tablero vista hace menos de 30 s es instantáneo. Los permisos se siguen comprobando en
    // el servidor en cada carga nueva; un cambio de permisos tarda como mucho 30 s en
    // reflejarse en una pestaña ya abierta (sin datos nuevos).
    staleTimes: { dynamic: 30 },
  },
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
