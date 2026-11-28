"use server";

import { z } from "zod";
import { db } from "@/db";
import { updateTag } from "next/cache";
import { requireAgencia } from "@/lib/dal";
import { etiquetaTableroCliente } from "@/lib/etiquetas-cache";
import { crearFuenteGa4 } from "./ga4";
import { ErrorGa4 } from "./ga4-errores";
import { datosParaLog, type ResultadoSincronizacion, sincronizarGa4 } from "./ga4-sync";
import { Ga4PropiedadId, type Ga4Propiedad } from "@/lib/contracts";
import { conectarPropiedad } from "./ga4-conexion";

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
  if (error instanceof z.ZodError) {
    const campo = error.issues[0]?.path[0];
    return {
      ok: false,
      mensaje:
        campo === "propiedadId"
          ? "El ID de la propiedad de GA4 debe contener solo dígitos."
          : "Identificador de cliente inválido.",
    };
  }
  console.error("[acciones-ga4] error inesperado", datosParaLog(error));
  return { ok: false, mensaje: MENSAJE_GENERICO };
}

/** Sincroniza GA4 del cliente (rango incremental). Solo equipo autenticado. */
export async function sincronizarClienteGa4(
  clientId: string,
): Promise<Resultado<ResultadoSincronizacion>> {
  // Fuera del try: requireAgencia() redirige (o lanza SinPermiso) lanzando una excepción que Next debe ver.
  await requireAgencia();
  try {
    const resultado = await sincronizarGa4({
      clientId: ClientId.parse(clientId),
      fuente: crearFuenteGa4(),
      baseDeDatos: db(),
    });
    updateTag(etiquetaTableroCliente(clientId));
    return { ok: true, ...resultado };
  } catch (error) {
    return aFallo(error);
  }
}

/** Propiedades GA4 a las que tiene acceso la cuenta de servicio. */
export async function listarPropiedadesGa4(): Promise<Resultado<{ propiedades: Ga4Propiedad[] }>> {
  await requireAgencia();
  try {
    return { ok: true, propiedades: await crearFuenteGa4().listarPropiedades() };
  } catch (error) {
    return aFallo(error);
  }
}

const EntradaConexion = z.object({
  clientId: ClientId,
  propiedadId: Ga4PropiedadId,
});

/** Conecta (o cambia) la propiedad GA4 de un cliente tras comprobar que la cuenta de servicio la ve. */
export async function conectarPropiedadGa4(
  clientId: string,
  propiedadId: string,
): Promise<Resultado<{ cambio: "nueva" | "cambiada" | "sin_cambios" | "reactivada" }>> {
  await requireAgencia();
  try {
    const entrada = EntradaConexion.parse({ clientId, propiedadId });
    const propiedades = await crearFuenteGa4().listarPropiedades();
    if (!propiedades.some((p) => p.id === entrada.propiedadId)) {
      return {
        ok: false,
        mensaje: "La cuenta de servicio no tiene acceso a esa propiedad de GA4.",
      };
    }
    const { cambio } = await conectarPropiedad({
      clientId: entrada.clientId,
      propiedadId: entrada.propiedadId,
      baseDeDatos: db(),
    });
    updateTag(etiquetaTableroCliente(entrada.clientId));
    return { ok: true, cambio };
  } catch (error) {
    return aFallo(error);
  }
}
