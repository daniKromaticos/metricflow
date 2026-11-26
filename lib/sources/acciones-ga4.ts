"use server";

import { z } from "zod";
import { db } from "@/db";
import { requireUser } from "@/lib/dal";
import { crearFuenteGa4 } from "./ga4";
import { ErrorGa4 } from "./ga4-errores";
import { datosParaLog, type ResultadoSincronizacion, sincronizarGa4 } from "./ga4-sync";
import type { Ga4Propiedad } from "@/lib/contracts";

const ClientId = z.uuid("Identificador de cliente inválido");

const MENSAJE_GENERICO =
  "No se pudo completar la operación con Google Analytics. Inténtalo de nuevo.";

type Resultado<T> = ({ ok: true } & T) | { ok: false; mensaje: string };

/**
 * En producción Next oculta el mensaje de los errores lanzados en Server Actions, así que se
 * devuelven como valor. Solo los ErrorGa4 (escritos por nosotros) muestran su mensaje.
 */
function aFallo(error: unknown): { ok: false; mensaje: string } {
  if (error instanceof ErrorGa4) return { ok: false, mensaje: error.message };
  if (error instanceof z.ZodError)
    return { ok: false, mensaje: "Identificador de cliente inválido." };
  console.error("[acciones-ga4] error inesperado", datosParaLog(error));
  return { ok: false, mensaje: MENSAJE_GENERICO };
}

/** Sincroniza GA4 del cliente (rango incremental). Solo equipo autenticado. */
export async function sincronizarClienteGa4(
  clientId: string,
): Promise<Resultado<ResultadoSincronizacion>> {
  // Fuera del try: requireUser() redirige lanzando una excepción que Next debe ver.
  await requireUser();
  try {
    const resultado = await sincronizarGa4({
      clientId: ClientId.parse(clientId),
      fuente: crearFuenteGa4(),
      baseDeDatos: db(),
    });
    return { ok: true, ...resultado };
  } catch (error) {
    return aFallo(error);
  }
}

/** Propiedades GA4 a las que tiene acceso la cuenta de servicio. */
export async function listarPropiedadesGa4(): Promise<Resultado<{ propiedades: Ga4Propiedad[] }>> {
  await requireUser();
  try {
    return { ok: true, propiedades: await crearFuenteGa4().listarPropiedades() };
  } catch (error) {
    return aFallo(error);
  }
}
