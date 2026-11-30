import type { TableroCliente } from "@/lib/contracts";
import { GraficosEvolucion } from "./graficos-evolucion";
import { EncabezadoSeccion, Panel, SeccionSinConectar, SinDatos } from "./seccion";
import { TablaCampanas } from "./tabla-campanas";
import { RejillaKpis } from "./tarjeta-kpi";

/** 6. Anuncios (Meta Ads): inversión, resultados y campañas. */
export function SeccionAnuncios({
  tablero,
  puedeConectar = true,
}: {
  tablero: TableroCliente;
  puedeConectar?: boolean;
}) {
  const { anuncios, periodo, actualizacion, cliente } = tablero;
  if (!anuncios) {
    return (
      <SeccionSinConectar
        titulo="Anuncios"
        fuente="Meta Ads"
        slugCliente={puedeConectar ? cliente.slug : undefined}
        paraCliente={!puedeConectar}
      />
    );
  }
  const k = anuncios.kpis;
  const { moneda } = anuncios;
  return (
    <section aria-labelledby="titulo-anuncios" className="flex flex-col gap-6">
      <EncabezadoSeccion
        id="titulo-anuncios"
        titulo="Anuncios"
        descripcion="Inversión, alcance y compras de las campañas de Meta Ads."
        fuentes={[{ nombre: "Meta Ads", actualizacion: actualizacion.metaAds ?? null }]}
      />

      <div className="flex flex-col gap-3">
        <h3 className="font-medium text-muted-foreground text-sm">Inversión y resultados</h3>
        <RejillaKpis
          periodo={periodo}
          moneda={moneda}
          kpis={[k.gasto, k.compras, k.valorCompras, k.roas, k.costePorCompra]}
        />
      </div>
      <div className="flex flex-col gap-3">
        <h3 className="font-medium text-muted-foreground text-sm">Entrega y eficiencia</h3>
        <RejillaKpis
          periodo={periodo}
          moneda={moneda}
          kpis={[k.alcance, k.impresiones, k.clicsEnlace, k.ctr, k.cpc, k.cpm]}
        />
      </div>

      <GraficosEvolucion
        series={anuncios.evolucion}
        mesParcial={periodo.mesParcial}
        moneda={moneda}
      />

      <Panel titulo="Campañas" descripcion="Ordenadas por gasto en el periodo">
        {anuncios.campanas.length === 0 ? (
          <SinDatos texto="Ninguna campaña tuvo actividad en este periodo." />
        ) : (
          <TablaCampanas
            campanas={anuncios.campanas}
            totales={anuncios.totalesCampanas}
            moneda={moneda}
            presupuestoVisible={anuncios.presupuestoVisible === true}
          />
        )}
      </Panel>
    </section>
  );
}
