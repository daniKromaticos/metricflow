// Alta del cliente demo "BECO (demo)" con su fuente `demo`. Idempotente.
// Uso: npm run db:seed-demo   (usa DATABASE_URL de .env.local; no imprime valores)
import { loadEnvConfig } from "@next/env";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "@/db/schema";
import { altaClienteDemo, CLIENTE_DEMO } from "@/lib/sources/demo-alta";
import type { BaseDeDatos } from "@/lib/sources/ga4-sync";

// Tooling de CLI: igual que drizzle.config.ts, carga .env.local como Next.
loadEnvConfig(process.cwd());

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Falta DATABASE_URL en .env.local.");

  const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
  const cliente = postgres(url, {
    prepare: false,
    max: 1,
    max_pipeline: 1,
    ssl: local ? undefined : "require",
  });
  try {
    const baseDeDatos = drizzle(cliente, { schema }) as unknown as BaseDeDatos;
    await altaClienteDemo(baseDeDatos);
    console.log(`Cliente demo listo: "${CLIENTE_DEMO.nombre}" (slug ${CLIENTE_DEMO.slug}).`);
  } finally {
    await cliente.end();
  }
}

main().catch((error: unknown) => {
  // Solo el mensaje: un error de conexión podría arrastrar la URL con la contraseña.
  const mensaje = error instanceof Error && /^Falta /.test(error.message) ? error.message : null;
  console.error(mensaje ?? "No se pudo dar de alta el cliente demo. Revisa DATABASE_URL.");
  process.exit(1);
});
