"use server";

import { z } from "zod";
import { db } from "@/db";
import { CredencialMetaCliente, MetaCuentaId, type MetaCuentaPublicitaria } from "@/lib/contracts";
import { refresh } from "next/cache";
import { requireAgencia } from "@/lib/dal";
import { crearFuenteMetaAds } from "./meta-ads";
import { conectarCuenta } from "./meta-ads-conexion";
import { fuenteMetaAdsDeCliente, leerCredencialMetaDeCliente } from "./meta-ads-credencial";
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
    // Los mensajes de CredencialMetaCliente son del contrato y nunca incluyen el valor recibido.
    if (campo === "token" || campo === "appSecret") {
      return { ok: false, mensaje: error.issues[0]?.message ?? "Credencial de Meta inválida." };
    }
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

/** Cuentas publicitarias a las que tiene acceso el usuario del sistema de Meta (agencia). */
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

/** Valida y lista las cuentas que ve un token propio de un cliente. No guarda nada. */
export async function verificarCredencialMetaAds(credencial: {
  token: string;
  appSecret?: string;
}): Promise<Resultado<{ cuentas: MetaCuentaPublicitaria[] }>> {
  await requireAgencia();
  try {
    const valida = CredencialMetaCliente.parse(credencial);
    return { ok: true, cuentas: await crearFuenteMetaAds(valida).listarCuentas() };
  } catch (error) {
    return aFallo(error);
  }
}

/** Cuentas que ve la credencial ya guardada del cliente (la de la agencia si no tiene propia). */
export async function listarCuentasMetaAdsDeCliente(
  clientId: string,
): Promise<Resultado<{ cuentas: MetaCuentaPublicitaria[] }>> {
  await requireAgencia();
  try {
    const fuente = await fuenteMetaAdsDeCliente(db(), ClientId.parse(clientId));
    return { ok: true, cuentas: await fuente.listarCuentas() };
  } catch (error) {
    return aFallo(error);
  }
}

const EntradaConexion = z.object({ clientId: ClientId, cuentaId: MetaCuentaId });

/**
 * Conecta (o cambia) la cuenta de Meta Ads de un cliente tras comprobar que la credencial efectiva
 * la ve. `credencial`: undefined = la guardada del cliente (o la de la agencia); "agencia" = vuelve
 * al usuario del sistema; objeto = token propio nuevo (se guarda en Vault).
 */
export async function conectarCuentaMetaAds(
  clientId: string,
  cuentaId: string,
  credencial?: { token: string; appSecret?: string } | "agencia",
): Promise<Resultado<{ cambio: "nueva" | "cambiada" | "sin_cambios" | "reactivada" }>> {
  await requireAgencia();
  try {
    const entrada = EntradaConexion.parse({ clientId, cuentaId });
    const nueva =
      credencial === undefined || credencial === "agencia"
        ? credencial
        : CredencialMetaCliente.parse(credencial);
    const efectiva =
      nueva === undefined ? await leerCredencialMetaDeCliente(db(), entrada.clientId) : nueva;
    const propia = typeof efectiva === "object" && efectiva !== null;
    const cuentas = await (
      propia ? crearFuenteMetaAds(efectiva) : crearFuenteMetaAds()
    ).listarCuentas();
    if (!cuentas.some((c) => c.id === entrada.cuentaId)) {
      return {
        ok: false,
        mensaje: propia
          ? "El token de Meta del cliente no tiene acceso a esa cuenta publicitaria."
          : "El usuario del sistema de Meta de la agencia no tiene acceso a esa cuenta publicitaria.",
      };
    }
    const { cambio } = await conectarCuenta({
      clientId: entrada.clientId,
      cuentaId: entrada.cuentaId,
      baseDeDatos: db(),
      credencial: nueva,
    });
    refresh();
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
    const id = ClientId.parse(clientId);
    const resultado = await sincronizarMetaAds({
      clientId: id,
      fuente: await fuenteMetaAdsDeCliente(db(), id),
      baseDeDatos: db(),
    });
    refresh();
    return { ok: true, ...resultado };
  } catch (error) {
    return aFallo(error);
  }
}
