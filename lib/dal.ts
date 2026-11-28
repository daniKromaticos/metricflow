import "server-only";

import { io } from "next/cache";
import { redirect } from "next/navigation";
import { cache } from "react";
import {
  type ClaimsSesion,
  esAgencia,
  evaluarIdentidad,
  evaluarSesion,
  puedeVerCliente,
  puedeVerSeccion,
  type ResultadoSesion,
  type Usuario,
  vieneDeEnlaceReciente,
} from "@/lib/auth/autorizacion";
import { buscarCuenta } from "@/lib/auth/perfiles";
import type { SeccionTablero } from "@/lib/contracts";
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

/**
 * Identidad del JWT + perfil de `usuarios` (o ALLOWED_EMAILS como admin de arranque).
 * Exportada para las acciones de login, que acaban de obtener los claims.
 */
export async function evaluarClaims(
  claims: ClaimsSesion | null | undefined,
): Promise<ResultadoSesion> {
  const identidad = evaluarIdentidad(claims);
  if (identidad.estado !== "ok") return identidad;
  const cuenta = await buscarCuenta(identidad.identidad.id);
  return evaluarSesion(claims, cuenta.perfil, env().ALLOWED_EMAILS, cuenta.emailConfirmado);
}

/** Lee y verifica la sesión (identidad + permisos). Una vez por request. */
export const leerSesion = cache(async (): Promise<ResultadoSesion> =>
  evaluarClaims(await leerClaims()),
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
 * Bajas: desactivar al usuario en el panel (usuarios.activo = false) corta el acceso en la
 * siguiente request, porque el perfil se lee en cada una. Los emails de ALLOWED_EMAILS son
 * admins de arranque: para quitarles el acceso hay que sacarlos de la variable y redesplegar.
 * Borrar o banear al usuario en Supabase NO basta por sí solo: getClaims() verifica el JWT
 * localmente y sigue valiendo hasta que expira (1 h por defecto).
 *
 * requireUser() solo prueba que es alguien autorizado. Para datos de un cliente, usa además
 * tieneAccesoCliente(); para operar (conexiones, sincronizar), requireAgencia().
 */
export async function requireUser(): Promise<Usuario> {
  const sesion = await leerSesion();
  if (sesion.estado === "sin-sesion") redirect("/login");
  if (sesion.estado === "no-autorizado") redirect("/auth/salir");
  return sesion.usuario;
}

/** Error de permisos: lo lanzan los require* cuando la sesión es válida pero no alcanza. */
export class SinPermiso extends Error {
  constructor(mensaje = "No tienes permiso para hacer esto.") {
    super(mensaje);
    this.name = "SinPermiso";
  }
}

/**
 * Equipo de la agencia (admin o equipo): conexiones, sincronizar, ver todos los clientes.
 * Un cliente que llega aquí recibe SinPermiso (las páginas lo convierten en notFound()).
 */
export async function requireAgencia(): Promise<Usuario> {
  const usuario = await requireUser();
  if (!esAgencia(usuario)) throw new SinPermiso();
  return usuario;
}

/** Admin de la agencia: gestión de usuarios. */
export async function requireAdmin(): Promise<Usuario> {
  const usuario = await requireUser();
  if (usuario.rol !== "admin") throw new SinPermiso();
  return usuario;
}

/**
 * Acceso al workspace de un cliente (y, si se indica, a una de sus secciones).
 * Devuelve false en vez de lanzar: quien llama responde notFound(), sin revelar si el
 * cliente existe.
 */
export async function tieneAccesoCliente(
  clientId: string,
  seccion?: SeccionTablero,
): Promise<boolean> {
  const usuario = await requireUser();
  if (!puedeVerCliente(usuario, clientId)) return false;
  return seccion === undefined || puedeVerSeccion(usuario, seccion);
}
