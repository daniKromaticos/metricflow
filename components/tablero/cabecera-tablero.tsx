import Link from "next/link";
import { Suspense } from "react";
import { ChevronLeft } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import type { SeccionTablero } from "@/lib/contracts";
import { LogoCliente } from "@/components/clientes/logo-cliente";
import { BarraPeriodo } from "./barra-periodo";
import { DistintivoDemo } from "./distintivos";
import { NavegacionSecciones } from "./navegacion-secciones";
import { TourBienvenida } from "./tour-bienvenida";
import { BarraCarga } from "@/components/marca/barra-carga";

/**
 * Cabecera del tablero: cliente, distintivo demo, periodo, selector y pestañas de sección.
 * Vive en el layout de /clientes/[slug] y persiste al cambiar de sección; la parte que depende
 * del periodo (BarraPeriodo) la resuelve el cliente a partir de la URL. No depende de ninguna
 * sección ni calcula el tablero.
 */
export function CabeceraTablero({
  cliente,
  esDemo,
  momento,
  secciones,
  esAgencia,
  tourPendiente = false,
  esCliente = false,
  variosClientes = false,
}: {
  cliente: { nombre: string; slug: string; logoVersion: string | null };
  esDemo: boolean;
  /** Instante (ISO) con el que el servidor resuelve el periodo. */
  momento: string;
  /** Secciones que el usuario puede ver. */
  secciones: readonly SeccionTablero[];
  esAgencia: boolean;
  /** El cliente aún no ha visto el tour de bienvenida: se abre solo en el Resumen. */
  tourPendiente?: boolean;
  /** El usuario es cliente: su tour se marca como visto al cerrarlo. */
  esCliente?: boolean;
  /** Es un cliente con más de un workspace: puede volver a su cartera («Mis clientes»). */
  variosClientes?: boolean;
}) {
  return (
    <header className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        {/* La agencia tiene cartera; un cliente solo si tiene más de un workspace. */}
        {esAgencia || variosClientes ? (
          <Link
            href="/"
            className="inline-flex w-fit items-center gap-0.5 text-sm text-muted-foreground hover:text-foreground"
          >
            <ChevronLeft className="size-4" aria-hidden="true" />
            {esAgencia ? "Clientes" : "Mis clientes"}
          </Link>
        ) : null}
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <LogoCliente
              nombre={cliente.nombre}
              slug={cliente.slug}
              logoVersion={cliente.logoVersion}
              tamano="md"
            />
            <h1 className="text-2xl font-semibold tracking-tight">{cliente.nombre}</h1>
            {esDemo ? <DistintivoDemo /> : null}
          </div>
          <TourBienvenida
            slug={cliente.slug}
            nombreCliente={cliente.nombre}
            pendiente={tourPendiente}
            marcar={esCliente}
          />
        </div>
      </div>
      {/* useSearchParams exige su propio Suspense; el fallback ya pinta las pestañas. */}
      <Suspense
        fallback={
          <>
            <Skeleton className="h-8 w-full max-w-md" />
            <NavegacionSecciones
              slug={cliente.slug}
              secciones={secciones}
              mostrarConexiones={esAgencia}
            />
          </>
        }
      >
        <BarraPeriodo
          slug={cliente.slug}
          secciones={secciones}
          esAgencia={esAgencia}
          momento={momento}
        />
      </Suspense>
    </header>
  );
}

export function CabeceraTableroCargando() {
  return (
    <div className="flex flex-col gap-4" role="status" aria-label="Cargando cliente">
      <BarraCarga />
      <div className="flex flex-col gap-2">
        <Skeleton className="h-4 w-20" />
        <div className="flex items-center gap-3">
          <Skeleton className="size-10 rounded-md" />
          <Skeleton className="h-8 w-56" />
        </div>
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>
      <Skeleton className="h-10 w-full max-w-md" />
    </div>
  );
}
