"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { requireAgencia } from "@/lib/dal";
import { borrarLogo, ErrorLogo, existeClienteActivo, guardarLogo, validarLogo } from "./logo";
import { LOGO_MAX_BYTES } from "./logo-limites";

const ClientId = z.uuid("Identificador de cliente inválido");

const MENSAJE_GENERICO = "No se pudo guardar el logo. Inténtalo de nuevo.";
const MENSAJE_SIN_CLIENTE = "El cliente no existe o está archivado.";

type Resultado = { ok: true } | { ok: false; mensaje: string };

function aFallo(error: unknown): { ok: false; mensaje: string } {
  if (error instanceof ErrorLogo) return { ok: false, mensaje: error.message };
  console.error("[acciones-logo] error inesperado", error instanceof Error ? error.name : "?");
  return { ok: false, mensaje: MENSAJE_GENERICO };
}

/** Sube o reemplaza el logo del cliente (campo "logo" del FormData). Solo agencia. */
export async function subirLogoCliente(clientId: string, formData: FormData): Promise<Resultado> {
  // Fuera del try: requireAgencia() redirige o lanza SinPermiso y Next debe verlo.
  await requireAgencia();
  try {
    const id = ClientId.safeParse(clientId);
    if (!id.success) return { ok: false, mensaje: "Identificador de cliente inválido." };
    const archivo = formData.get("logo");
    if (!(archivo instanceof File)) return { ok: false, mensaje: "Elige un archivo de imagen." };
    // Antes de leer el cuerpo a memoria.
    if (archivo.size > LOGO_MAX_BYTES) {
      return {
        ok: false,
        mensaje: `El logo pesa demasiado: el máximo es ${LOGO_MAX_BYTES / 1024} KB.`,
      };
    }
    const bytes = new Uint8Array(await archivo.arrayBuffer());
    validarLogo(bytes, archivo.type);

    const baseDeDatos = db();
    if (!(await existeClienteActivo(id.data, baseDeDatos))) {
      return { ok: false, mensaje: MENSAJE_SIN_CLIENTE };
    }
    await guardarLogo({ clientId: id.data, bytes, mime: archivo.type, baseDeDatos });
    refresh();
    return { ok: true };
  } catch (error) {
    return aFallo(error);
  }
}

/** Quita el logo del cliente. Solo agencia. */
export async function quitarLogoCliente(clientId: string): Promise<Resultado> {
  await requireAgencia();
  try {
    const id = ClientId.safeParse(clientId);
    if (!id.success) return { ok: false, mensaje: "Identificador de cliente inválido." };
    const baseDeDatos = db();
    if (!(await existeClienteActivo(id.data, baseDeDatos))) {
      return { ok: false, mensaje: MENSAJE_SIN_CLIENTE };
    }
    await borrarLogo({ clientId: id.data, baseDeDatos });
    refresh();
    return { ok: true };
  } catch (error) {
    return aFallo(error);
  }
}
