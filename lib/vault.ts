import "server-only";

import { type SQL, sql } from "drizzle-orm";

/**
 * Secretos de clientes en Supabase Vault (regla 1 de CLAUDE.md). Única puerta a `vault`: el resto
 * del código guarda solo el id (data_sources.secret_id). El borrado no está aquí: lo hace el
 * trigger data_sources_borrar_secreto (migración 0001) al borrar la fuente o cambiar su secret_id.
 *
 * Funciona dentro de una transacción (pasa `tx`). Nunca registres el valor de un secreto.
 */
/** Cualquier base o transacción de Drizzle (postgres-js o PGlite en tests). */
type Conexion = { execute: (consulta: SQL) => PromiseLike<unknown> };

/** Filas de `execute` en postgres-js (array) y en PGlite (`{ rows }`). */
function filas(resultado: unknown): Record<string, unknown>[] {
  if (Array.isArray(resultado)) return resultado as Record<string, unknown>[];
  const conFilas = resultado as { rows?: unknown };
  return Array.isArray(conFilas.rows) ? (conFilas.rows as Record<string, unknown>[]) : [];
}

/**
 * Guarda un secreto nuevo y devuelve su id. `descripcion` NO debe contener el secreto (p. ej.
 * "meta_ads:<clientId>"); el nombre se deja null para no chocar con el índice único de Vault.
 */
export async function guardarSecreto(
  conexion: Conexion,
  valor: string,
  descripcion: string,
): Promise<string> {
  const resultado = await conexion.execute(
    sql`select vault.create_secret(${valor}, null, ${descripcion}) as id`,
  );
  const id = filas(resultado)[0]?.id;
  if (typeof id !== "string") throw new Error("Vault no devolvió el id del secreto.");
  return id;
}

/** Valor descifrado del secreto, o null si no existe. */
export async function leerSecreto(conexion: Conexion, id: string): Promise<string | null> {
  const resultado = await conexion.execute(
    sql`select decrypted_secret from vault.decrypted_secrets where id = ${id}`,
  );
  const valor = filas(resultado)[0]?.decrypted_secret;
  return typeof valor === "string" ? valor : null;
}
