import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import type { SeccionTablero, TableroCliente } from "@/lib/contracts";
import { DistintivoDemo } from "./distintivos";
import { formatearRango } from "./formato";
import { NavegacionSecciones } from "./navegacion-secciones";

/** Cabecera del tablero: cliente, distintivo demo, periodo comparado y pestañas de sección. */
export function CabeceraTablero({
  tablero,
  secciones,
  esAgencia,
}: {
  tablero: TableroCliente;
  /** Secciones que el usuario puede ver. */
  secciones: readonly SeccionTablero[];
  esAgencia: boolean;
}) {
  const { cliente, periodo, esDemo } = tablero;
  return (
    <header className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        {/* Solo la agencia tiene cartera: un cliente tiene un único workspace. */}
        {esAgencia ? (
          <Link
            href="/"
            className="inline-flex w-fit items-center gap-0.5 text-sm text-muted-foreground hover:text-foreground"
          >
            <ChevronLeft className="size-4" aria-hidden="true" />
            Clientes
          </Link>
        ) : null}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">{cliente.nombre}</h1>
          {esDemo ? <DistintivoDemo /> : null}
        </div>
        <p className="text-sm text-muted-foreground">
          Periodo: {formatearRango(periodo.desde, periodo.hasta)} · comparado con{" "}
          {formatearRango(periodo.anteriorDesde, periodo.anteriorHasta)}
        </p>
      </div>
      <NavegacionSecciones
        slug={cliente.slug}
        secciones={secciones}
        mostrarConexiones={esAgencia}
      />
    </header>
  );
}

export function CabeceraTableroCargando() {
  return (
    <div className="flex flex-col gap-4" role="status" aria-label="Cargando cliente">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-4 w-20" />
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>
      <Skeleton className="h-10 w-full max-w-md" />
    </div>
  );
}
