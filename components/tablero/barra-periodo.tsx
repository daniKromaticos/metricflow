"use client";

import { usePathname, useSearchParams } from "next/navigation";
import type { SeccionTablero } from "@/lib/contracts";
import { limitesDelPeriodo, resolverPeriodo } from "@/lib/rules/periodos";
import { formatearRango } from "./formato";
import { NavegacionSecciones } from "./navegacion-secciones";
import { leerSeleccion } from "./periodo";
import { SelectorPeriodo } from "./selector-periodo";

/**
 * Parte de la cabecera que depende del periodo: texto «Periodo: … comparado con …», selector y
 * pestañas (que conservan ?periodo / ?desde&hasta). Vive en el cliente porque el layout no recibe
 * searchParams y así la cabecera persiste al cambiar de sección. El periodo efectivo y los
 * límites se calculan con las mismas funciones puras que el servidor (zona fija) y el mismo
 * `momento`, así coinciden con el tablero y no hay desajuste de hidratación.
 * En Conexiones no hay periodo: solo las pestañas.
 */
export function BarraPeriodo({
  slug,
  secciones,
  esAgencia,
  momento,
}: {
  slug: string;
  secciones: readonly SeccionTablero[];
  esAgencia: boolean;
  /** Instante (ISO) con el que el servidor resuelve el periodo. */
  momento: string;
}) {
  const pathname = usePathname();
  const parametros = useSearchParams();
  const seleccion = leerSeleccion({
    desde: parametros.get("desde") ?? undefined,
    hasta: parametros.get("hasta") ?? undefined,
    periodo: parametros.get("periodo") ?? undefined,
  });
  const mostrarPeriodo = !pathname.replace(/\/+$/, "").endsWith("/conexiones");
  const ahora = new Date(momento);
  const periodo = mostrarPeriodo ? resolverPeriodo(ahora, seleccion) : undefined;
  const limites = mostrarPeriodo ? limitesDelPeriodo(ahora) : undefined;

  return (
    <>
      {periodo ? (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <p data-tour="comparacion" className="text-sm text-muted-foreground">
            Periodo: {formatearRango(periodo.desde, periodo.hasta)} · comparado con{" "}
            {formatearRango(periodo.anteriorDesde, periodo.anteriorHasta)}
          </p>
          <div data-tour="periodo">
            <SelectorPeriodo
              key={
                seleccion.tipo === "personalizado"
                  ? `${seleccion.desde}_${seleccion.hasta}`
                  : seleccion.preset
              }
              seleccion={seleccion}
              limites={limites}
              periodo={periodo}
            />
          </div>
        </div>
      ) : null}
      <NavegacionSecciones
        slug={slug}
        secciones={secciones}
        mostrarConexiones={esAgencia}
        seleccion={seleccion}
      />
    </>
  );
}
