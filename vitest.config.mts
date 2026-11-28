import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  resolve: {
    tsconfigPaths: true,
    alias: {
      // `server-only` lanza fuera del bundler de Next; en tests es un módulo vacío.
      "server-only": fileURLToPath(new URL("./test/server-only-vacio.ts", import.meta.url)),
    },
  },
  test: {
    // Por defecto node (lib/rules, lib/sources, lib/ai).
    // Los tests de componentes declaran `// @vitest-environment jsdom`.
    environment: "node",
    include: ["**/*.test.{ts,tsx}"],
    exclude: ["node_modules/**", ".next/**"],
    // Las suites con PGlite aplican TODAS las migraciones en su beforeAll; en paralelo
    // (una por worker) superan los 10 s por defecto en máquinas lentas o en CI.
    hookTimeout: 60_000,
  },
});
