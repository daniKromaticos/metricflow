import "server-only";

import { io } from "next/cache";
import { redirect } from "next/navigation";
import { cache } from "react";
import {
  evaluarSesion,
  type ResultadoSesion,
  type Usuario,
  vieneDeEnlaceReciente,
} from "@/lib/auth/autorizacion";
import { env } from "@/lib/env";
import { supabaseServidor } from "@/lib/supabase/server";

export type { Usuario };

/**
 * Claims verificados del JWT (firma comprobada por Supabase). Una vez por request.
 * `io()`: getClaims() compara la expiración con Date.now(). Con partialPrefetching el App
 * Shell puede leer cookies, pero no el reloj; io() saca esta lectura de todo prerender y la
 * deja para la request real (así tampoco se comparte una sesión a través de una caché).
 */
const leerClaims = cache(async () => {
  await io();
  const supabase = await supabaseServidor();
  const { data, error } = await supabase.auth.getClaims();
  return error ? null : (data?.claims ?? null);
});

/** Lee y verifica la sesión contra la allowlist. */
export const leerSesion = cache(async (): Promise<ResultadoSesion> =>
  evaluarSesion(await leerClaims(), env().ALLOWED_EMAILS),
);

/**
 * ¿Puede esta sesión fijar la contraseña? Solo si se creó hace poco desde un enlace de
 * correo (invitación o recuperación). Llamar después de requireUser().
 */
export async function sesionDeEnlaceReciente(): Promise<boolean> {
  return vieneDeEnlaceReciente(await leerClaims());
}

/**
 * ÚNICA puerta a los datos. Toda página, Server Action y Route Handler la llama
 * antes de tocar la base. Sin sesión → /login. Sesión fuera de la allowlist → /auth/salir,
 * que la cierra (un Server Component no puede borrar cookies) y manda a /login con el aviso.
 *
 * Con cacheComponents: el componente que la llama va dentro de un <Suspense>, y TODO dato
 * sensible se renderiza dentro de ese Suspense, después de `await requireUser()`. Lo que
 * queda fuera entra en el static shell. Cada página llama requireUser() por sí misma:
 * el layout no protege a sus páginas.
 *
 * Bajas: quitar el email de ALLOWED_EMAILS (y redesplegar) corta el acceso en la siguiente
 * request. Borrar o banear al usuario en Supabase NO basta por sí solo: getClaims() verifica
 * el JWT localmente y sigue valiendo hasta que expira (1 h por defecto).
 */
export async function requireUser(): Promise<Usuario> {
  const sesion = await leerSesion();
  if (sesion.estado === "sin-sesion") redirect("/login");
  if (sesion.estado === "no-autorizado") redirect("/auth/salir");
  return sesion.usuario;
}
