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
    // Supavisor (pooler de Supabase, puerto 6543) en modo transacción se cuelga con consultas
    // encadenadas (pipelining) en una misma conexión: se envían y la respuesta nunca llega
    // (pg_stat_activity: "active" + ClientRead hasta el statement_timeout, 57014). Una
    // consulta en vuelo por conexión lo evita (README de postgres.js, sección PgBouncer).
    max_pipeline: 1,
    // Red de seguridad si el pooler deja de responder: falla en 20 s (QUERY_TIMEOUT) y el
    // pool reconecta, en vez de colgar la app 2 minutos.
    query_timeout: 20,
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
