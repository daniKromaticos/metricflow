"use client";

import type { MetaCuentaPublicitaria } from "@/lib/contracts";
import { conectarCuentaMetaAds, sincronizarClienteMetaAds } from "@/lib/sources/acciones-meta-ads";
import { FormularioConexion, type TextosFormulario } from "./formulario-conexion";

const TEXTOS: TextosFormulario = {
  idEtiqueta: "etiqueta-cuenta-meta-ads",
  etiqueta: "Cuenta publicitaria de Meta",
  placeholder: "Elige una cuenta publicitaria",
  botonCambiar: "Cambiar cuenta",
  errorPorDefecto: "No se pudieron cargar las cuentas publicitarias de Meta.",
  sinRecursos:
    "El token de Meta no tiene acceso a ninguna cuenta publicitaria. Asigna la cuenta al usuario del sistema en el Business Manager.",
  sinConexion: "Conecta una cuenta publicitaria para sincronizar.",
  yaConectada: "Esa cuenta ya estaba conectada.",
  conectada: "Cuenta conectada. Sincroniza para traer los datos.",
  cambiada:
    "Cuenta cambiada. Se borraron los datos de la anterior: sincroniza para traer los nuevos.",
  tituloCambio: "¿Cambiar de cuenta publicitaria?",
  descripcionCambio: (dias) =>
    `Se borrarán los ${dias} días de datos guardados de la cuenta actual. Los datos de la nueva se traerán en la próxima sincronización.`,
};

/** "Nombre · Negocio · id" (el negocio se omite si Meta no lo informa). */
export const etiquetaCuentaMeta = (c: MetaCuentaPublicitaria) =>
  [c.nombre, c.negocio, c.id].filter(Boolean).join(" · ");

/** Selector de cuenta publicitaria, conexión y sincronización manual de Meta Ads para un cliente. */
export function FormularioMetaAds({
  clientId,
  cuentaActual,
  habilitada,
  diasGuardados,
  cuentas,
  errorCuentas,
}: {
  clientId: string;
  /** ID de la cuenta guardada (aunque esté deshabilitada), o null si no hay fuente. */
  cuentaActual: string | null;
  /** false si la fuente guardada está deshabilitada: no se puede sincronizar hasta reactivarla. */
  habilitada: boolean;
  diasGuardados: number;
  /** Cuentas accesibles; null si no se pudieron cargar (ver errorCuentas). */
  cuentas: MetaCuentaPublicitaria[] | null;
  errorCuentas: string | null;
}) {
  return (
    <FormularioConexion
      clientId={clientId}
      actual={cuentaActual}
      habilitada={habilitada}
      diasGuardados={diasGuardados}
      recursos={cuentas?.map((c) => ({ id: c.id, etiqueta: etiquetaCuentaMeta(c) })) ?? null}
      errorRecursos={errorCuentas}
      textos={TEXTOS}
      conectarAccion={conectarCuentaMetaAds}
      sincronizarAccion={sincronizarClienteMetaAds}
    />
  );
}
