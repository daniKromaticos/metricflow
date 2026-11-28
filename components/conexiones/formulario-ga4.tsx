"use client";

import { RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { formatearEntero } from "@/components/tablero/formato";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { Ga4Propiedad } from "@/lib/contracts";
import { conectarPropiedadGa4, sincronizarClienteGa4 } from "@/lib/sources/acciones-ga4";

type Aviso = { tipo: "ok" | "error"; texto: string };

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
  const router = useRouter();
  const [elegida, setElegida] = useState<string | null>(propiedadActual);
  const [confirmando, setConfirmando] = useState(false);
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const [conectando, iniciarConexion] = useTransition();
  const [sincronizando, iniciarSincronizacion] = useTransition();
  const ocupado = conectando || sincronizando;

  const conectada = propiedadActual !== null && habilitada;
  // Elegir la misma propiedad guardada pero deshabilitada sirve para reactivarla.
  const cambia = elegida !== null && (elegida !== propiedadActual || !habilitada);
  // Cambiar a otra propiedad borra el histórico guardado, aunque la fuente esté deshabilitada.
  const borraHistorico =
    propiedadActual !== null && elegida !== propiedadActual && diasGuardados > 0;

  function conectar() {
    if (!elegida) return;
    const propiedadId = elegida;
    setAviso(null);
    iniciarConexion(async () => {
      const r = await conectarPropiedadGa4(clientId, propiedadId);
      if (!r.ok) setAviso({ tipo: "error", texto: r.mensaje });
      else
        setAviso({
          tipo: "ok",
          texto:
            r.cambio === "sin_cambios"
              ? "Esa propiedad ya estaba conectada."
              : r.cambio === "nueva"
                ? "Propiedad conectada. Sincroniza para traer los datos."
                : r.cambio === "reactivada"
                  ? "Conexión reactivada. Sincroniza para traer los datos."
                  : "Propiedad cambiada. Se borraron los datos de la anterior: sincroniza para traer los nuevos.",
        });
      router.refresh();
    });
  }

  function alPulsarConectar() {
    // Cambiar de propiedad borra el histórico guardado: se pide confirmación.
    if (borraHistorico) setConfirmando(true);
    else conectar();
  }

  function sincronizar() {
    setAviso(null);
    iniciarSincronizacion(async () => {
      const r = await sincronizarClienteGa4(clientId);
      if (!r.ok) setAviso({ tipo: "error", texto: r.mensaje });
      else if (r.omitida)
        setAviso({ tipo: "ok", texto: "Otra sincronización más reciente ya actualizó los datos." });
      else
        setAviso({
          tipo: "ok",
          texto: `Sincronizado del ${r.desde} al ${r.hasta}: ${formatearEntero(r.filas)} ${r.filas === 1 ? "fila guardada" : "filas guardadas"}.`,
        });
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-4">
      {propiedades === null ? (
        <p role="alert" className="text-sm text-destructive">
          {errorPropiedades ?? "No se pudieron cargar las propiedades de Google Analytics."}
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          <Label id="etiqueta-propiedad-ga4">Propiedad de Google Analytics</Label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Select
              value={elegida}
              onValueChange={(v) => setElegida(v)}
              items={propiedades.map((p) => ({ value: p.id, label: etiqueta(p) }))}
              disabled={ocupado}
            >
              <SelectTrigger
                aria-labelledby="etiqueta-propiedad-ga4"
                className="h-9 w-full sm:max-w-xl"
              >
                <SelectValue placeholder="Elige una propiedad" />
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                {propiedades.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {etiqueta(p)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button onClick={alPulsarConectar} disabled={!cambia || ocupado} className="h-9">
              {conectando ? "Conectando…" : conectada ? "Cambiar propiedad" : "Conectar"}
            </Button>
          </div>
          {propiedades.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              La cuenta de servicio no tiene acceso a ninguna propiedad. Agrégala como lector en
              Google Analytics.
            </p>
          ) : null}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button variant="outline" onClick={sincronizar} disabled={!conectada || ocupado}>
          <RefreshCw className={sincronizando ? "animate-spin" : undefined} aria-hidden="true" />
          {sincronizando ? "Sincronizando…" : "Sincronizar ahora"}
        </Button>
        {conectada ? null : (
          <span className="text-sm text-muted-foreground">
            Conecta una propiedad para sincronizar.
          </span>
        )}
      </div>

      <div aria-live="polite">
        {aviso ? (
          <p
            role={aviso.tipo === "error" ? "alert" : "status"}
            className={aviso.tipo === "error" ? "text-sm text-destructive" : "text-sm"}
          >
            {aviso.texto}
          </p>
        ) : null}
      </div>

      <AlertDialog open={confirmando} onOpenChange={setConfirmando}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Cambiar de propiedad?</AlertDialogTitle>
            <AlertDialogDescription>
              Se borrarán los {formatearEntero(diasGuardados)} días de datos guardados de la
              propiedad actual. Los datos de la nueva se traerán en la próxima sincronización.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={conectar}>
              Borrar y cambiar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
