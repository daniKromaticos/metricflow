"use client";

import { useState } from "react";
import type { MetaCuentaPublicitaria, OrigenCredencialMeta } from "@/lib/contracts";
import { conectarCuentaMetaAds, sincronizarClienteMetaAds } from "@/lib/sources/acciones-meta-ads";
import { PanelTokenCliente, UsarCredencialAgencia } from "./credencial-meta-ads";
import { ETIQUETA_CREDENCIAL } from "./etiquetas-credencial";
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

/** Selector de credencial, cuenta publicitaria, conexión y sincronización manual de Meta Ads para un cliente. */
export function FormularioMetaAds({
  clientId,
  cuentaActual,
  habilitada,
  diasGuardados,
  cuentas,
  errorCuentas,
  credencial = "agencia",
}: {
  clientId: string;
  /** ID de la cuenta guardada (aunque esté deshabilitada), o null si no hay fuente. */
  cuentaActual: string | null;
  /** false si la fuente guardada está deshabilitada: no se puede sincronizar hasta reactivarla. */
  habilitada: boolean;
  diasGuardados: number;
  /** Cuentas accesibles con la credencial de la agencia; null si no se pudieron cargar. */
  cuentas: MetaCuentaPublicitaria[] | null;
  errorCuentas: string | null;
  /** Credencial con la que está guardada la conexión. */
  credencial?: OrigenCredencialMeta;
}) {
  const [modo, setModo] = useState<OrigenCredencialMeta>(credencial);
  const opciones: OrigenCredencialMeta[] = ["agencia", "cliente"];

  return (
    <div className="flex flex-col gap-4">
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">Credencial</legend>
        <div className="flex flex-col gap-2 sm:flex-row sm:gap-6">
          {opciones.map((o) => (
            <label key={o} className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name={`credencial-meta-${clientId}`}
                value={o}
                checked={modo === o}
                onChange={() => setModo(o)}
                className="size-4 accent-primary"
              />
              {ETIQUETA_CREDENCIAL[o]}
            </label>
          ))}
        </div>
      </fieldset>

      {modo === "cliente" ? (
        <PanelTokenCliente
          clientId={clientId}
          cuentaActual={cuentaActual}
          habilitada={habilitada}
          diasGuardados={diasGuardados}
          credencialGuardada={credencial}
        />
      ) : credencial === "cliente" && cuentaActual !== null ? (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-muted-foreground">
            Esta cuenta se lee hoy con el token propio del cliente.
          </p>
          <UsarCredencialAgencia clientId={clientId} cuentaActual={cuentaActual} />
        </div>
      ) : (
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
      )}
    </div>
  );
}
