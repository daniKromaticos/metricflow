import { AlertTriangle, CheckCircle2, PlugZap } from "lucide-react";
import type { ReactNode } from "react";
import { formatearEntero } from "@/components/tablero/formato";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatearDiaIso, formatearFechaHora, formatearRelativo } from "./formato-conexion";
import { BarraCarga } from "@/components/marca/barra-carga";

/** Parte común del estado de una conexión (GA4, Meta Ads...) que muestra la tarjeta. */
export type EstadoConexionBase = {
  habilitada: boolean;
  ultimaSincronizacion: Date | null;
  ultimoError: string | null;
  diasGuardados: number;
  primerDia: string | null;
  ultimoDia: string | null;
};

/** Estado de la conexión de una fuente del cliente; el formulario (selector y sincronizar) llega como children. */
export function TarjetaConexion({
  titulo,
  descripcion,
  etiquetaRecurso,
  idRecurso,
  conexion,
  nombreRecurso,
  ahora,
  insignias,
  children,
}: {
  titulo: string;
  descripcion: string;
  /** Nombre del recurso conectado: "Propiedad", "Cuenta publicitaria"... */
  etiquetaRecurso: string;
  /** ID del recurso guardado, o null si no hay fuente. */
  idRecurso: string | null;
  conexion: EstadoConexionBase | null;
  /** Nombre legible del recurso conectado, si se pudo resolver. */
  nombreRecurso: string | null;
  ahora: Date;
  /** Insignias extra junto al estado (p. ej. con qué credencial se lee la cuenta). */
  insignias?: ReactNode;
  children: ReactNode;
}) {
  const conectada = conexion !== null && conexion.habilitada;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2 text-lg">
          {titulo}
          {conectada ? (
            <Badge variant="secondary">
              <CheckCircle2 aria-hidden="true" /> Conectada
            </Badge>
          ) : (
            <Badge variant="outline">
              <PlugZap aria-hidden="true" /> Sin conectar
            </Badge>
          )}
          {insignias}
        </CardTitle>
        <CardDescription>{descripcion}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        {conexion ? (
          <Detalle
            conexion={conexion}
            etiquetaRecurso={etiquetaRecurso}
            idRecurso={idRecurso}
            nombre={nombreRecurso}
            ahora={ahora}
          />
        ) : null}
        {conexion?.ultimoError ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
          >
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-medium">Falló la última sincronización</p>
              <p>{conexion.ultimoError}</p>
            </div>
          </div>
        ) : null}
        {children}
      </CardContent>
    </Card>
  );
}

function Detalle({
  conexion,
  etiquetaRecurso,
  idRecurso,
  nombre,
  ahora,
}: {
  conexion: EstadoConexionBase;
  etiquetaRecurso: string;
  idRecurso: string | null;
  nombre: string | null;
  ahora: Date;
}) {
  const { ultimaSincronizacion, diasGuardados, primerDia, ultimoDia } = conexion;
  return (
    <dl className="grid gap-4 text-sm sm:grid-cols-3">
      <div>
        <dt className="text-muted-foreground">{etiquetaRecurso}</dt>
        <dd className="font-medium">
          {nombre ? `${nombre} (${idRecurso})` : `ID ${idRecurso}`}
          {conexion.habilitada ? null : " · deshabilitada"}
        </dd>
      </div>
      <div>
        <dt className="text-muted-foreground">Última sincronización</dt>
        <dd className="font-medium">
          {ultimaSincronizacion ? (
            <>
              {formatearRelativo(ultimaSincronizacion, ahora)}
              <span className="block text-xs font-normal text-muted-foreground">
                {formatearFechaHora(ultimaSincronizacion)}
              </span>
            </>
          ) : (
            "Todavía no se sincronizó"
          )}
        </dd>
      </div>
      <div>
        <dt className="text-muted-foreground">Datos guardados</dt>
        <dd className="font-medium">
          {diasGuardados === 0 || !primerDia || !ultimoDia ? (
            "Sin datos"
          ) : (
            <>
              {formatearEntero(diasGuardados)} {diasGuardados === 1 ? "día" : "días"}
              <span className="block text-xs font-normal text-muted-foreground">
                {formatearDiaIso(primerDia)} – {formatearDiaIso(ultimoDia)}
              </span>
            </>
          )}
        </dd>
      </div>
    </dl>
  );
}

export function TarjetaConexionCargando({ titulo }: { titulo: string }) {
  return (
    <Card role="status" aria-label={`Cargando conexión de ${titulo}`}>
      <BarraCarga />
      <CardHeader>
        <Skeleton className="h-6 w-48" />
        <Skeleton className="h-4 w-72 max-w-full" />
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-8 w-full max-w-md" />
      </CardContent>
    </Card>
  );
}
