import type { TableroCliente } from "@/lib/contracts";
import { GraficosEvolucion } from "./graficos-evolucion";
import { EncabezadoSeccion } from "./seccion";
import { RejillaKpis } from "./tarjeta-kpi";

/** 1. Resumen SEO & GEO. Siempre hay datos de resumen; cada fuente muestra su estado. */
export function SeccionResumen({ tablero }: { tablero: TableroCliente }) {
  const { resumen, periodo, actualizacion } = tablero;
  const k = resumen.kpis;
  return (
    <section aria-labelledby="titulo-resumen" className="flex flex-col gap-6">
      <EncabezadoSeccion
        id="titulo-resumen"
        titulo="Resumen SEO & GEO"
        descripcion="Visibilidad orgánica en Google y en motores de IA, comparada con el periodo anterior."
        fuentes={[
          { nombre: "Search Console", actualizacion: actualizacion.gsc },
          { nombre: "Google Analytics", actualizacion: actualizacion.ga4 },
          { nombre: "GEO", actualizacion: actualizacion.geo },
        ]}
      />
      <RejillaKpis
        periodo={periodo}
        kpis={[
          k.clicsOrganicos,
          k.impresiones,
          k.posicionMedia,
          k.ctr,
          k.usuariosOrganicos,
          k.sesionesOrganicas,
          k.visibilidadIa,
        ]}
      />
      <GraficosEvolucion series={resumen.evolucion} mesParcial={periodo.mesParcial} />
    </section>
  );
}
