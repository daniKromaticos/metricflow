import type { OrigenCredencialMeta } from "@/lib/contracts";

/** Texto visible de cada origen de credencial de Meta Ads (módulo sin "use client": lo usan Server y Client Components). */
export const ETIQUETA_CREDENCIAL: Record<OrigenCredencialMeta, string> = {
  agencia: "Usuario del sistema de la agencia",
  cliente: "Token propio del cliente",
};
