import Link from "next/link";
import type { ReactNode } from "react";
import { PlugZap } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { EstadoFuente } from "./distintivos";
import { BarraCarga } from "@/components/marca/barra-carga";

/** Cabecera de una sección: título, descripción y estado de actualización de sus fuentes. */
export function EncabezadoSeccion({
  id,
  titulo,
  descripcion,
  fuentes,
}: {
  id: string;
  titulo: string;
  descripcion: string;
  fuentes: { nombre: string; actualizacion: string | null }[];
}) {
  return (
    <div className="flex flex-col gap-2">
      <div>
        <h2 id={id} className="text-xl font-semibold tracking-tight">
          {titulo}
        </h2>
        <p className="text-sm text-muted-foreground">{descripcion}</p>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        {fuentes.map((f) => (
          <EstadoFuente key={f.nombre} {...f} />
        ))}
      </div>
    </div>
  );
}

/** Estado vacío: la fuente de la sección no está conectada para este cliente. */
export function SeccionSinConectar({
  titulo,
  fuente,
  slugCliente,
  paraCliente = false,
}: {
  titulo: string;
  fuente: string;
  /** Si se pasa, enlaza a la pantalla de Conexiones del cliente. */
  slugCliente?: string;
  /** Usuario cliente: sin enlace a Conexiones y con un mensaje que no le pide hacer nada. */
  paraCliente?: boolean;
}) {
  return (
    <section aria-labelledby="titulo-sin-conectar" className="flex flex-col gap-4">
      <h2 id="titulo-sin-conectar" className="text-xl font-semibold tracking-tight">
        {titulo}
      </h2>
      <Card>
        <CardContent className="flex flex-col items-center gap-2 py-10 text-center">
          <PlugZap className="size-8 text-muted-foreground" aria-hidden="true" />
          <p className="font-medium">Sin conectar</p>
          <p className="max-w-md text-sm text-muted-foreground">
            {paraCliente
              ? "Esta fuente aún no está conectada. Tu agencia te avisará cuando esté lista."
              : `${fuente} todavía no está conectada para este cliente, por eso no hay datos que mostrar en esta sección.`}
          </p>
          {slugCliente ? (
            <Link
              href={`/clientes/${slugCliente}/conexiones`}
              className="text-sm font-medium underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              Ir a Conexiones
            </Link>
          ) : null}
        </CardContent>
      </Card>
    </section>
  );
}

/** Tarjeta contenedora con título para gráficos y tablas. */
export function Panel({
  titulo,
  descripcion,
  children,
  className,
}: {
  titulo: string;
  descripcion?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle>{titulo}</CardTitle>
        {descripcion ? <CardDescription>{descripcion}</CardDescription> : null}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

/** Mensaje para tablas o listas sin filas. */
export function SinDatos({ texto = "No hay datos para este periodo." }: { texto?: string }) {
  return <p className="py-6 text-center text-sm text-muted-foreground">{texto}</p>;
}

export function SeccionCargando() {
  return (
    <div className="flex flex-col gap-6" role="status" aria-label="Cargando datos del tablero">
      <BarraCarga />
      <div className="flex flex-col gap-2">
        <Skeleton className="h-6 w-64" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-28 rounded-xl" />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Skeleton className="h-72 rounded-xl" />
        <Skeleton className="h-72 rounded-xl" />
      </div>
    </div>
  );
}

/** Tarjetas por grupo del esqueleto del Resumen: Anuncios (3), Tráfico web (4), Ecommerce (4). */
const ESQUELETO_RESUMEN = [3, 4, 4] as const;

/**
 * Esqueleto FIJO del Resumen: misma estructura que la página final (encabezado y grupos con
 * título y tarjetas KPI de la misma altura, en la misma rejilla) para que nada salte al cargar.
 */
export function ResumenCargando() {
  return (
    <div className="flex flex-col gap-8" role="status" aria-label="Cargando el resumen">
      <BarraCarga />
      <div className="flex flex-col gap-2">
        <Skeleton className="h-7 w-40" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      {ESQUELETO_RESUMEN.map((tarjetas, g) => (
        <div key={g} className="flex flex-col gap-3">
          <Skeleton className="h-6 w-48" />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: tarjetas }, (_, i) => (
              <Card key={i} size="sm" aria-hidden="true">
                <CardContent className="flex flex-col gap-1.5">
                  <Skeleton className="h-5 w-28" />
                  <Skeleton className="h-8 w-24" />
                  <Skeleton className="h-4 w-36" />
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
