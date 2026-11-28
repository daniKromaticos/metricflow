"use client";

import type { Ga4Propiedad } from "@/lib/contracts";
import { conectarPropiedadGa4, sincronizarClienteGa4 } from "@/lib/sources/acciones-ga4";
import { FormularioConexion, type TextosFormulario } from "./formulario-conexion";

const TEXTOS: TextosFormulario = {
  idEtiqueta: "etiqueta-propiedad-ga4",
  etiqueta: "Propiedad de Google Analytics",
  placeholder: "Elige una propiedad",
  botonCambiar: "Cambiar propiedad",
  errorPorDefecto: "No se pudieron cargar las propiedades de Google Analytics.",
  sinRecursos:
    "La cuenta de servicio no tiene acceso a ninguna propiedad. Agrégala como lector en Google Analytics.",
  sinConexion: "Conecta una propiedad para sincronizar.",
  yaConectada: "Esa propiedad ya estaba conectada.",
  conectada: "Propiedad conectada. Sincroniza para traer los datos.",
  cambiada:
    "Propiedad cambiada. Se borraron los datos de la anterior: sincroniza para traer los nuevos.",
  tituloCambio: "¿Cambiar de propiedad?",
  descripcionCambio: (dias) =>
    `Se borrarán los ${dias} días de datos guardados de la propiedad actual. Los datos de la nueva se traerán en la próxima sincronización.`,
};

const etiqueta = (p: Ga4Propiedad) => `${p.nombre} · ${p.cuenta} · ${p.id}`;

/** Selector de propiedad, conexión y sincronización manual de GA4 para un cliente. */
export function FormularioGa4({
  clientId,
  propiedadActual,
  habilitada,
  diasGuardados,
  propiedades,
  errorPropiedades,
}: {
  clientId: string;
  /** ID de la propiedad guardada (aunque esté deshabilitada), o null si no hay fuente. */
  propiedadActual: string | null;
  /** false si la fuente guardada está deshabilitada: no se puede sincronizar hasta reactivarla. */
  habilitada: boolean;
  diasGuardados: number;
  /** Propiedades accesibles; null si no se pudieron cargar (ver errorPropiedades). */
  propiedades: Ga4Propiedad[] | null;
  errorPropiedades: string | null;
}) {
  return (
    <FormularioConexion
      clientId={clientId}
      actual={propiedadActual}
      habilitada={habilitada}
      diasGuardados={diasGuardados}
      recursos={propiedades?.map((p) => ({ id: p.id, etiqueta: etiqueta(p) })) ?? null}
      errorRecursos={errorPropiedades}
      textos={TEXTOS}
      conectarAccion={conectarPropiedadGa4}
      sincronizarAccion={sincronizarClienteGa4}
    />
  );
}
