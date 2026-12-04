import "server-only";

import type { OrigenCredencialMeta } from "@/lib/contracts";

export type TipoErrorMetaAds =
  "credenciales" | "permisos" | "limite" | "formato" | "red" | "desconocido";

/** Error de Meta Ads con mensaje en español para el equipo (sin el token): se puede mostrar tal cual. */
export class ErrorMetaAds extends Error {
  constructor(
    mensaje: string,
    readonly tipo: TipoErrorMetaAds,
  ) {
    super(mensaje);
    this.name = "ErrorMetaAds";
  }
}

type CuerpoError = { error?: { code?: unknown; error_subcode?: unknown } } | null | undefined;

/**
 * Traduce una respuesta de error de la Graph API a un ErrorMetaAds. Nunca incluye el texto que
 * devuelve Meta (podría reflejar parámetros de la petición), solo códigos numéricos.
 */
export function traducirErrorMeta(
  estado: number,
  cuerpo: CuerpoError,
  origen: OrigenCredencialMeta = "agencia",
): ErrorMetaAds {
  const deCliente = origen === "cliente";
  const codigo = Number(cuerpo?.error?.code);
  const sub = Number(cuerpo?.error?.error_subcode);

  if (codigo === 190 || (estado === 401 && !Number.isFinite(codigo))) {
    return new ErrorMetaAds(
      deCliente
        ? "El token de Meta de este cliente no es válido o caducó. " +
            "Pide uno nuevo al cliente y actualízalo en Conexiones."
        : "Meta rechazó el token del usuario del sistema (inválido, revocado o caducado). " +
            "Genera uno nuevo en el Business Manager y actualiza META_SYSTEM_USER_TOKEN.",
      "credenciales",
    );
  }
  if ([4, 17, 32, 613, 80000, 80003, 80004, 80005].includes(codigo) || estado === 429) {
    return new ErrorMetaAds(
      "Se alcanzó el límite de llamadas de la API de Meta. Inténtalo de nuevo en unos minutos.",
      "limite",
    );
  }
  if (codigo === 10 || (codigo >= 200 && codigo <= 299) || estado === 403) {
    return new ErrorMetaAds(
      deCliente
        ? "El token de Meta de este cliente no tiene permiso sobre esta cuenta publicitaria. " +
            "Pide al cliente que le asigne la cuenta con permiso ads_read."
        : "El usuario del sistema de Meta no tiene permiso sobre esta cuenta publicitaria. " +
            "Asígnala al usuario en el Business Manager con permiso ads_read.",
      "permisos",
    );
  }
  if (codigo === 1 && sub === 1504018) {
    return new ErrorMetaAds(
      "Meta indicó que la consulta pide demasiados datos. Acorta el rango de fechas.",
      "limite",
    );
  }
  if (estado >= 500) {
    return new ErrorMetaAds(
      `Meta no está disponible en este momento (HTTP ${estado}). Inténtalo de nuevo más tarde.`,
      "red",
    );
  }
  return new ErrorMetaAds(
    `Error inesperado de la API de Meta (HTTP ${estado}${Number.isFinite(codigo) ? `, código ${codigo}` : ""}).`,
    "desconocido",
  );
}
