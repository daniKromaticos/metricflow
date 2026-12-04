import "server-only";

import { and, eq } from "drizzle-orm";
import { dataSources } from "@/db/schema";
import { CredencialMetaCliente } from "@/lib/contracts";
import { leerSecreto } from "@/lib/vault";
import { crearFuenteMetaAds, type FuenteMetaAdsExtendida } from "./meta-ads";
import { ErrorMetaAds } from "./meta-ads-errores";
import type { BaseDeDatos } from "./meta-ads-sync";

const MENSAJE_NO_DISPONIBLE =
  "La credencial de Meta de este cliente no está disponible. " +
  "Vuelve a introducir el token en Conexiones.";

/**
 * Credencial propia guardada en Vault para la fuente meta_ads del cliente, o null si usa la de la
 * agencia. Si el secreto falta o está corrupto lanza ErrorMetaAds sin incluir su contenido.
 */
export async function leerCredencialMetaDeCliente(
  baseDeDatos: BaseDeDatos,
  clientId: string,
): Promise<CredencialMetaCliente | null> {
  const [fuente] = await baseDeDatos
    .select({ secretId: dataSources.secretId })
    .from(dataSources)
    .where(and(eq(dataSources.clientId, clientId), eq(dataSources.kind, "meta_ads")))
    .limit(1);
  if (!fuente?.secretId) return null;
  const crudo = await leerSecreto(baseDeDatos, fuente.secretId);
  if (crudo === null) throw new ErrorMetaAds(MENSAJE_NO_DISPONIBLE, "credenciales");
  try {
    return CredencialMetaCliente.parse(JSON.parse(crudo));
  } catch {
    // Sin propagar el error original: podría citar fragmentos del secreto.
    throw new ErrorMetaAds(MENSAJE_NO_DISPONIBLE, "credenciales");
  }
}

/** Fuente Meta Ads con la credencial del cliente si la tiene; si no, la de la agencia. */
export async function fuenteMetaAdsDeCliente(
  baseDeDatos: BaseDeDatos,
  clientId: string,
): Promise<FuenteMetaAdsExtendida> {
  const credencial = await leerCredencialMetaDeCliente(baseDeDatos, clientId);
  return credencial ? crearFuenteMetaAds(credencial) : crearFuenteMetaAds();
}
