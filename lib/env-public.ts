import { z } from "zod";
import { es } from "zod/locales";

/**
 * Variables públicas (`NEXT_PUBLIC_*`): se incrustan en el bundle del navegador.
 * Aquí NUNCA va un secreto. Las variables de servidor están en `lib/env.ts`.
 */
export const publicEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url({ protocol: /^https?$/ }),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
  /**
   * Origen público de la app (p. ej. https://metricflow.agencia.com), sin barra final.
   * Lo usan los enlaces de acceso que genera el panel de administración. Opcional en local
   * (se usa el origen de la petición); recomendado en producción.
   */
  NEXT_PUBLIC_SITE_URL: z.url({ protocol: /^https?$/ }).optional(),
});

export type PublicEnv = z.infer<typeof publicEnvSchema>;

type Fuente = Record<string, string | undefined>;

/** Problema de configuración: nombre de la variable y explicación. Nunca el valor. */
export type EnvIssue = { variable: string; mensaje: string };

/** Error de configuración. El mensaje lista variables y problemas, nunca valores. */
export class EnvError extends Error {
  override name = "EnvError";

  constructor(readonly issues: EnvIssue[]) {
    const lineas = issues.map(({ variable, mensaje }) => `  - ${variable}: ${mensaje}`);
    super(
      `Variables de entorno inválidas o faltantes:\n${lineas.join("\n")}\nRevisa .env.example.`,
    );
  }
}

/** Recorta espacios y saltos de línea (frecuentes al pegar en Vercel); vacío = ausente. */
export function limpiarFuente(source: Fuente): Fuente {
  const limpia: Fuente = {};
  for (const [clave, valor] of Object.entries(source)) {
    const recortado = valor?.trim();
    limpia[clave] = recortado === "" ? undefined : recortado;
  }
  return limpia;
}

/**
 * Valida con mensajes de Zod en español (sin config global) y suma las reglas
 * cruzadas, que corren aparte para reportar todos los problemas en un solo paso.
 */
export function validar<T extends z.ZodType>(
  schema: T,
  source: Fuente,
  reglasCruzadas: (source: Fuente) => EnvIssue[] = () => [],
): z.output<T> {
  const fuente = limpiarFuente(source);
  const result = schema.safeParse(fuente, { error: es().localeError });
  const issues: EnvIssue[] = result.success
    ? []
    : result.error.issues.map((issue) => ({
        variable: issue.path.join(".") || "(entorno)",
        mensaje: issue.message,
      }));
  issues.push(...reglasCruzadas(fuente));
  if (issues.length > 0 || !result.success) throw new EnvError(issues);
  return result.data;
}

/** En producción la URL de Supabase debe ser https (en local, Supabase CLI usa http). */
export function reglasPublicas(source: Fuente): EnvIssue[] {
  const url = source.NEXT_PUBLIC_SUPABASE_URL;
  if (source.NODE_ENV === "production" && url?.startsWith("http://")) {
    return [{ variable: "NEXT_PUBLIC_SUPABASE_URL", mensaje: "debe usar https en producción" }];
  }
  return [];
}

export function parsePublicEnv(source: Fuente): PublicEnv {
  return validar(publicEnvSchema, source, reglasPublicas);
}

let cache: PublicEnv | undefined;

/**
 * Next solo incrusta `NEXT_PUBLIC_*` si se referencian literalmente,
 * por eso se listan una por una en vez de pasar `process.env` entero.
 */
export function publicEnv(): PublicEnv {
  cache ??= parsePublicEnv({
    NODE_ENV: process.env.NODE_ENV,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL || undefined,
  });
  return cache;
}
