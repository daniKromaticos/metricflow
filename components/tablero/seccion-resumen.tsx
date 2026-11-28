import type { TableroCliente } from "@/lib/contracts";
import { GraficosEvolucion } from "./graficos-evolucion";
import { EncabezadoSeccion, SeccionSinConectar } from "./seccion";
import { RejillaKpis } from "./tarjeta-kpi";

/**
 * 1. Resumen SEO & GEO. Cada fuente muestra su estado. `resumen` es null solo si el usuario
 * no tiene permiso (el servidor lo recorta): las páginas ya responden 404/redirigen antes.
 */
export function SeccionResumen({
  tablero,
  puedeConectar = true,
}: {
  tablero: TableroCliente;
  puedeConectar?: boolean;
}) {
  const { resumen, periodo, actualizacion } = tablero;
  if (!resumen) {
    return (
      <SeccionSinConectar
        titulo="Resumen SEO & GEO"
        fuente="Las fuentes de datos"
        slugCliente={puedeConectar ? tablero.cliente.slug : undefined}
        paraCliente={!puedeConectar}
      />
    );
  }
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
