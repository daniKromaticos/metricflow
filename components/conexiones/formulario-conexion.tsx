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

type Aviso = { tipo: "ok" | "error"; texto: string };

export type Recurso = { id: string; etiqueta: string };

export type ResultadoConectar =
  | { ok: true; cambio: "nueva" | "cambiada" | "sin_cambios" | "reactivada" }
  | { ok: false; mensaje: string };

export type ResultadoSincronizar =
  | { ok: true; desde: string; hasta: string; filas: number; omitida?: boolean }
  | { ok: false; mensaje: string };

/** Textos que cambian entre fuentes (propiedad de GA4, cuenta de Meta Ads...). */
export type TextosFormulario = {
  /** Id único de la etiqueta del selector (aria-labelledby). */
  idEtiqueta: string;
  etiqueta: string;
  placeholder: string;
  botonCambiar: string;
  errorPorDefecto: string;
  /** Mensaje cuando la fuente no devuelve ningún recurso accesible. */
  sinRecursos: string;
  sinConexion: string;
  yaConectada: string;
  conectada: string;
  cambiada: string;
  tituloCambio: string;
  /** Texto del diálogo, dado el número de días ya formateado. */
  descripcionCambio: (dias: string) => string;
};

/** Selector de recurso, conexión y sincronización manual de una fuente para un cliente. */
export function FormularioConexion({
  clientId,
  actual,
  habilitada,
  diasGuardados,
  recursos,
  errorRecursos,
  textos,
  conectarAccion,
  sincronizarAccion,
}: {
  clientId: string;
  /** ID del recurso guardado (aunque esté deshabilitado), o null si no hay fuente. */
  actual: string | null;
  /** false si la fuente guardada está deshabilitada: no se puede sincronizar hasta reactivarla. */
  habilitada: boolean;
  diasGuardados: number;
  /** Recursos accesibles; null si no se pudieron cargar (ver errorRecursos). */
  recursos: Recurso[] | null;
  errorRecursos: string | null;
  textos: TextosFormulario;
  conectarAccion: (clientId: string, recursoId: string) => Promise<ResultadoConectar>;
  sincronizarAccion: (clientId: string) => Promise<ResultadoSincronizar>;
}) {
  const router = useRouter();
  const [elegida, setElegida] = useState<string | null>(actual);
  const [confirmando, setConfirmando] = useState(false);
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const [conectando, iniciarConexion] = useTransition();
  const [sincronizando, iniciarSincronizacion] = useTransition();
  const ocupado = conectando || sincronizando;

  const conectada = actual !== null && habilitada;
  // Elegir el mismo recurso guardado pero deshabilitado sirve para reactivarlo.
  const cambia = elegida !== null && (elegida !== actual || !habilitada);
  // Cambiar a otro recurso borra el histórico guardado, aunque la fuente esté deshabilitada.
  const borraHistorico = actual !== null && elegida !== actual && diasGuardados > 0;

  function conectar() {
    if (!elegida) return;
    const recursoId = elegida;
    setAviso(null);
    iniciarConexion(async () => {
      const r = await conectarAccion(clientId, recursoId);
      if (!r.ok) setAviso({ tipo: "error", texto: r.mensaje });
      else
        setAviso({
          tipo: "ok",
          texto:
            r.cambio === "sin_cambios"
              ? textos.yaConectada
              : r.cambio === "nueva"
                ? textos.conectada
                : r.cambio === "reactivada"
                  ? "Conexión reactivada. Sincroniza para traer los datos."
                  : textos.cambiada,
        });
      router.refresh();
    });
  }

  function alPulsarConectar() {
    // Cambiar de recurso borra el histórico guardado: se pide confirmación.
    if (borraHistorico) setConfirmando(true);
    else conectar();
  }

  function sincronizar() {
    setAviso(null);
    iniciarSincronizacion(async () => {
      const r = await sincronizarAccion(clientId);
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
      {recursos === null ? (
        <p role="alert" className="text-sm text-destructive">
          {errorRecursos ?? textos.errorPorDefecto}
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          <Label id={textos.idEtiqueta}>{textos.etiqueta}</Label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Select
              value={elegida}
              onValueChange={(v) => setElegida(v)}
              items={recursos.map((p) => ({ value: p.id, label: p.etiqueta }))}
              disabled={ocupado}
            >
              <SelectTrigger aria-labelledby={textos.idEtiqueta} className="h-9 w-full sm:max-w-xl">
                <SelectValue placeholder={textos.placeholder} />
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                {recursos.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.etiqueta}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button onClick={alPulsarConectar} disabled={!cambia || ocupado} className="h-9">
              {conectando ? "Conectando…" : conectada ? textos.botonCambiar : "Conectar"}
            </Button>
          </div>
          {recursos.length === 0 ? (
            <p className="text-sm text-muted-foreground">{textos.sinRecursos}</p>
          ) : null}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button variant="outline" onClick={sincronizar} disabled={!conectada || ocupado}>
          <RefreshCw className={sincronizando ? "animate-spin" : undefined} aria-hidden="true" />
          {sincronizando ? "Sincronizando…" : "Sincronizar ahora"}
        </Button>
        {conectada ? null : (
          <span className="text-sm text-muted-foreground">{textos.sinConexion}</span>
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
            <AlertDialogTitle>{textos.tituloCambio}</AlertDialogTitle>
            <AlertDialogDescription>
              {textos.descripcionCambio(formatearEntero(diasGuardados))}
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
