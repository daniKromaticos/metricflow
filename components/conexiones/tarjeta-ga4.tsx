import { AlertTriangle, CheckCircle2, PlugZap } from "lucide-react";
import type { ReactNode } from "react";
import { formatearEntero } from "@/components/tablero/formato";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { EstadoConexionGa4 } from "@/lib/sources/ga4-conexion";
import { formatearDiaIso, formatearFechaHora, formatearRelativo } from "./formato-conexion";

/** Estado de la conexión GA4 del cliente; el formulario (selector y sincronizar) llega como children. */
export function TarjetaGa4({
  conexion,
  nombrePropiedad,
  ahora,
  children,
}: {
  conexion: EstadoConexionGa4 | null;
  /** Nombre legible de la propiedad conectada, si se pudo resolver. */
  nombrePropiedad: string | null;
  ahora: Date;
  children: ReactNode;
}) {
  const conectada = conexion !== null && conexion.habilitada;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2 text-lg">
          Google Analytics 4
          {conectada ? (
            <Badge variant="secondary">
              <CheckCircle2 aria-hidden="true" /> Conectada
            </Badge>
          ) : (
            <Badge variant="outline">
              <PlugZap aria-hidden="true" /> Sin conectar
            </Badge>
          )}
        </CardTitle>
        <CardDescription>
          Sesiones, usuarios y conversiones del sitio del cliente, por canal y campaña.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        {conexion ? <Detalle conexion={conexion} nombre={nombrePropiedad} ahora={ahora} /> : null}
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
  nombre,
  ahora,
}: {
  conexion: EstadoConexionGa4;
  nombre: string | null;
  ahora: Date;
}) {
  const { ultimaSincronizacion, diasGuardados, primerDia, ultimoDia } = conexion;
  return (
    <dl className="grid gap-4 text-sm sm:grid-cols-3">
      <div>
        <dt className="text-muted-foreground">Propiedad</dt>
        <dd className="font-medium">
          {nombre ? `${nombre} (${conexion.propiedadId})` : `ID ${conexion.propiedadId}`}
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

export function TarjetaGa4Cargando() {
  return (
    <Card role="status" aria-label="Cargando conexión de Google Analytics 4">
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
