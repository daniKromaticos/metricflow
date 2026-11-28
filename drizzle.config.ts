import { loadEnvConfig } from "@next/env";
import { defineConfig } from "drizzle-kit";

// Tooling de CLI: única excepción a "el entorno se lee en lib/env.ts".
// Carga .env.local igual que Next. `generate` y `check` no usan la URL; `migrate` sí.
loadEnvConfig(process.cwd());

// Las migraciones van por conexión directa o session pooler (5432), no por el pooler
// en modo transacción (6543) que usa la app: el DDL necesita una sesión estable.
const url = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
if (!url && process.argv.some((arg) => arg === "migrate" || arg === "studio")) {
  throw new Error("Falta DIRECT_URL (o DATABASE_URL) en .env.local para correr migraciones.");
}

export default defineConfig({
  dialect: "postgresql",
  schema: "./db/schema.ts",
  out: "./db/migrations",
  dbCredentials: { url: url ?? "" },
  strict: true,
  verbose: true,
});
