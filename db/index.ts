import "server-only";

import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { env } from "@/lib/env";
import * as schema from "./schema";

function crear() {
  const { DATABASE_URL, NODE_ENV } = env();
  const cliente = postgres(DATABASE_URL, {
    // El pooler de Supabase en modo transacción (puerto 6543) no admite prepared statements.
    prepare: false,
    // Pocas conexiones por instancia: en Vercel hay muchas instancias contra el mismo pooler.
    max: 5,
    idle_timeout: 20,
    connect_timeout: 10,
    // postgres.js no activa TLS por sí solo.
    ssl: NODE_ENV === "production" ? "require" : undefined,
  });
  return drizzle(cliente, { schema });
}

type Db = ReturnType<typeof crear>;

// Una conexión por proceso; en dev se reutiliza entre recargas (HMR).
const contenedor = globalThis as unknown as { __metricflowDb?: Db };

/** Acceso a Postgres. Solo desde código que ya pasó por requireUser() (lib/dal.ts). */
export function db(): Db {
  contenedor.__metricflowDb ??= crear();
  return contenedor.__metricflowDb;
}
