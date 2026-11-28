"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { requireAdmin, SinPermiso } from "@/lib/dal";
import { env } from "@/lib/env";
import { publicEnv } from "@/lib/env-public";
import { SinClaveAdmin, supabaseAdmin } from "@/lib/supabase/admin";
import type { ResultadoAdmin } from "./tipos";
import {
  actualizarUsuario,
  type ClienteAdminAuth,
  type Contexto,
  desactivarUsuario,
  ErrorAdmin,
  generarEnlaceAcceso,
  invitarUsuario,
  reactivarUsuario,
  reenviarInvitacion,
  resolverOrigen,
} from "./usuarios";

const IdUsuario = z.uuid("Identificador de usuario inválido");
const SIN_PERMISO = "No tienes permiso.";
const MENSAJE_GENERICO = "No se pudo completar la operación. Inténtalo de nuevo.";

function aFallo(error: unknown): { ok: false; mensaje: string } {
  if (error instanceof ErrorAdmin || error instanceof SinClaveAdmin) {
    return { ok: false, mensaje: error.message };
  }
  if (error instanceof SinPermiso) return { ok: false, mensaje: SIN_PERMISO };
  if (error instanceof z.ZodError) {
    return { ok: false, mensaje: error.issues[0]?.message ?? "Datos inválidos." };
  }
  console.error("[admin-acciones] error inesperado", error instanceof Error ? error.name : "?");
  return { ok: false, mensaje: MENSAJE_GENERICO };
}

/**
 * Autoriza y ejecuta. requireAdmin() va FUERA del try de la operación: sus redirecciones
 * (sin sesión) deben llegar a Next. Si la sesión es válida pero no es admin, responde sin permiso.
 */
async function comoAdmin<T extends object>(
  operacion: (ctx: Contexto) => Promise<T>,
): Promise<ResultadoAdmin<T>> {
  let ctx: Contexto;
  try {
    const admin = await requireAdmin();
    ctx = { actor: { id: admin.id, email: admin.email }, emailsArranque: env().ALLOWED_EMAILS };
  } catch (error) {
    if (error instanceof SinPermiso) return { ok: false, mensaje: SIN_PERMISO };
    throw error;
  }
  try {
    const resultado = await operacion(ctx);
    revalidatePath("/admin/usuarios");
    return { ok: true, ...resultado };
  } catch (error) {
    return aFallo(error);
  }
}

const clienteAdmin = (): ClienteAdminAuth => supabaseAdmin();

/** Invita a un usuario por correo. `entrada` se valida con DatosUsuario en el servidor. */
export async function invitarUsuarioAccion(entrada: unknown) {
  return comoAdmin(async (ctx) => {
    const r = await invitarUsuario(db(), clienteAdmin(), entrada, ctx);
    return { correoEnviado: r.correoEnviado, vinculada: r.vinculada };
  });
}

export async function actualizarUsuarioAccion(id: string, cambios: unknown) {
  return comoAdmin(async (ctx) => {
    await actualizarUsuario(db(), IdUsuario.parse(id), cambios, ctx);
    return {};
  });
}

export async function desactivarUsuarioAccion(id: string) {
  return comoAdmin(async (ctx) => {
    await desactivarUsuario(db(), clienteAdmin(), IdUsuario.parse(id), ctx);
    return {};
  });
}

export async function reactivarUsuarioAccion(id: string) {
  return comoAdmin(async (ctx) => {
    await reactivarUsuario(db(), clienteAdmin(), IdUsuario.parse(id), ctx);
    return {};
  });
}

export async function reenviarInvitacionAccion(id: string) {
  return comoAdmin(async (ctx) => {
    await reenviarInvitacion(db(), clienteAdmin(), IdUsuario.parse(id), ctx);
    return {};
  });
}

/** Origen de la app: NEXT_PUBLIC_SITE_URL si existe; si no, el de la petición. */
async function origenDeLaApp(): Promise<string> {
  const produccion = env().NODE_ENV === "production";
  const fijo = resolverOrigen(publicEnv().NEXT_PUBLIC_SITE_URL, produccion);
  if (fijo) return fijo;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const protocolo = h.get("x-forwarded-proto") ?? (produccion ? "https" : "http");
  const origen =
    resolverOrigen(h.get("origin"), produccion) ??
    resolverOrigen(host ? `${protocolo}://${host}` : null, produccion);
  if (!origen) throw new ErrorAdmin("No se pudo determinar la dirección de la aplicación.");
  return origen;
}

/**
 * Genera un enlace de acceso para entregar a mano. Caduca según «Email OTP expiration» de
 * Supabase (por defecto 24 h) y es de un solo uso.
 */
export async function generarEnlaceAccesoAccion(id: string) {
  return comoAdmin(async (ctx) => {
    const r = await generarEnlaceAcceso(
      db(),
      clienteAdmin(),
      IdUsuario.parse(id),
      await origenDeLaApp(),
      ctx,
    );
    return { enlace: r.enlace, tipo: r.tipo, caducaEnHoras: 24 };
  });
}
