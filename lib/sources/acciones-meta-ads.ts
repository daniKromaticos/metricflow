"use server";

import { z } from "zod";
import { db } from "@/db";
import { MetaCuentaId, type MetaCuentaPublicitaria } from "@/lib/contracts";
import { updateTag } from "next/cache";
import { requireAgencia } from "@/lib/dal";
import { etiquetaTableroCliente } from "@/lib/etiquetas-cache";
import { crearFuenteMetaAds } from "./meta-ads";
import { conectarCuenta } from "./meta-ads-conexion";
import { ErrorMetaAds } from "./meta-ads-errores";
import {
  datosParaLog,
  type ResultadoSincronizacionMetaAds,
  sincronizarMetaAds,
} from "./meta-ads-sync";

const ClientId = z.uuid("Identificador de cliente inválido");

const MENSAJE_GENERICO = "No se pudo completar la operación con Meta Ads. Inténtalo de nuevo.";

type Resultado<T> = ({ ok: true } & T) | { ok: false; mensaje: string };

/**
 * En producción Next oculta el mensaje de los errores lanzados en Server Actions, así que se
 * devuelven como valor. Solo los ErrorMetaAds (escritos por nosotros) muestran su mensaje.
 */
function aFallo(error: unknown): { ok: false; mensaje: string } {
  if (error instanceof ErrorMetaAds) return { ok: false, mensaje: error.message };
  if (error instanceof z.ZodError) {
    const campo = error.issues[0]?.path[0];
    return {
      ok: false,
      mensaje:
        campo === "cuentaId"
          ? "El ID de la cuenta publicitaria de Meta debe contener solo dígitos."
          : "Identificador de cliente inválido.",
    };
  }
  console.error("[acciones-meta-ads] error inesperado", datosParaLog(error));
  return { ok: false, mensaje: MENSAJE_GENERICO };
}

/** Cuentas publicitarias a las que tiene acceso el usuario del sistema de Meta. */
export async function listarCuentasMetaAds(): Promise<
  Resultado<{ cuentas: MetaCuentaPublicitaria[] }>
> {
  // Fuera del try: requireAgencia() redirige (o lanza SinPermiso) lanzando una excepción que Next debe ver.
  await requireAgencia();
  try {
    return { ok: true, cuentas: await crearFuenteMetaAds().listarCuentas() };
  } catch (error) {
    return aFallo(error);
  }
}

const EntradaConexion = z.object({ clientId: ClientId, cuentaId: MetaCuentaId });

/** Conecta (o cambia) la cuenta de Meta Ads de un cliente tras comprobar que el usuario del sistema la ve. */
export async function conectarCuentaMetaAds(
  clientId: string,
  cuentaId: string,
): Promise<Resultado<{ cambio: "nueva" | "cambiada" | "sin_cambios" | "reactivada" }>> {
  await requireAgencia();
  try {
    const entrada = EntradaConexion.parse({ clientId, cuentaId });
    const cuentas = await crearFuenteMetaAds().listarCuentas();
    if (!cuentas.some((c) => c.id === entrada.cuentaId)) {
      return {
        ok: false,
        mensaje: "El usuario del sistema de Meta no tiene acceso a esa cuenta publicitaria.",
      };
    }
    const { cambio } = await conectarCuenta({
      clientId: entrada.clientId,
      cuentaId: entrada.cuentaId,
      baseDeDatos: db(),
    });
    updateTag(etiquetaTableroCliente(entrada.clientId));
    return { ok: true, cambio };
  } catch (error) {
    return aFallo(error);
  }
}

/** Sincroniza Meta Ads del cliente (rango incremental). Solo equipo autenticado. */
export async function sincronizarClienteMetaAds(
  clientId: string,
): Promise<Resultado<ResultadoSincronizacionMetaAds>> {
  await requireAgencia();
  try {
    const resultado = await sincronizarMetaAds({
      clientId: ClientId.parse(clientId),
      fuente: crearFuenteMetaAds(),
      baseDeDatos: db(),
    });
    updateTag(etiquetaTableroCliente(clientId));
    return { ok: true, ...resultado };
  } catch (error) {
    return aFallo(error);
  }
}
