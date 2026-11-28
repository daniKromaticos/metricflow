import "server-only";

import { z } from "zod";
import { type EnvIssue, publicEnvSchema, reglasPublicas, validar } from "./env-public";

/** Lista separada por comas → emails en minúsculas, sin duplicados. */
const listaDeEmails = z
  .string()
  .transform((valor) => [
    ...new Set(
      valor
        .split(",")
        .map((email) => email.trim().toLowerCase())
        .filter(Boolean),
    ),
  ])
  .pipe(z.array(z.email()).min(1, "debe tener al menos un email"));

/** GA4 vía Workload Identity Federation (Vercel OIDC). Sin claves JSON. Todo o nada. */
const gcpKeys = [
  "GCP_PROJECT_NUMBER",
  "GCP_WORKLOAD_IDENTITY_POOL_ID",
  "GCP_WORKLOAD_IDENTITY_POOL_PROVIDER_ID",
  "GCP_SERVICE_ACCOUNT_EMAIL",
] as const;

export const serverEnvSchema = publicEnvSchema.extend({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),

  // Postgres de Supabase (Drizzle). También da acceso a Vault.
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),

  // Allowlist del equipo de la agencia (la usa lib/dal.ts; comparar en minúsculas).
  ALLOWED_EMAILS: listaDeEmails,

  // Clave secreta de Supabase (sb_secret_…): SOLO para lib/supabase/admin.ts (invitar,
  // desactivar usuarios). Salta RLS y todo permiso: nunca en el navegador ni en logs.
  // Opcional: sin ella el panel de administración no puede invitar.
  SUPABASE_SECRET_KEY: z.string().min(20, "clave secreta de Supabase demasiado corta").optional(),

  // Claude API. Opcional hasta la Fase 5; lib/ai exige su presencia al usarla.
  ANTHROPIC_API_KEY: z.string().startsWith("sk-ant-").optional(),

  // Meta (Marketing API): token del usuario del sistema del Business Manager de la agencia.
  // Credencial de la agencia, no de un cliente (DECISIONES). Opcional hasta conectar Meta.
  META_SYSTEM_USER_TOKEN: z.string().min(20, "token de Meta demasiado corto").optional(),

  GCP_PROJECT_NUMBER: z.string().regex(/^\d+$/, "debe ser numérico").optional(),
  GCP_WORKLOAD_IDENTITY_POOL_ID: z.string().optional(),
  GCP_WORKLOAD_IDENTITY_POOL_PROVIDER_ID: z.string().optional(),
  GCP_SERVICE_ACCOUNT_EMAIL: z.email().optional(),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

function reglasServidor(source: Record<string, string | undefined>): EnvIssue[] {
  const issues = reglasPublicas(source);
  const definidas = gcpKeys.filter((key) => source[key] !== undefined);
  if (definidas.length > 0 && definidas.length < gcpKeys.length) {
    for (const key of gcpKeys) {
      if (source[key] === undefined) {
        issues.push({
          variable: key,
          mensaje: "falta: las variables GCP_* van todas juntas o ninguna",
        });
      }
    }
  }
  return issues;
}

export function parseServerEnv(source: Record<string, string | undefined>): ServerEnv {
  return validar(serverEnvSchema, source, reglasServidor);
}

let cache: ServerEnv | undefined;

/** Entorno de servidor validado. Se valida al arrancar (instrumentation.ts) y se cachea. */
export function env(): ServerEnv {
  cache ??= parseServerEnv(process.env);
  return cache;
}
