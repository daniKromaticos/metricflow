import type { Kpi, TableroCliente } from "@/lib/contracts";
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
  // Solo se pinta lo que llega: al rol cliente el servidor le manda únicamente alcance,
  // impresiones y clics en enlaces (sin inversión, evolución ni campañas).
  const definidos = (kpis: (Kpi | undefined)[]) => kpis.filter((x): x is Kpi => x !== undefined);
  const inversion = definidos([k.gasto, k.compras, k.valorCompras, k.roas, k.costePorCompra]);
  const entrega = definidos([k.alcance, k.impresiones, k.clicsEnlace, k.ctr, k.cpc, k.cpm]);
  const completa = inversion.length > 0;
  return (
    <section aria-labelledby="titulo-anuncios" className="flex flex-col gap-6">
      <EncabezadoSeccion
        id="titulo-anuncios"
        titulo="Anuncios"
        descripcion={
          completa
            ? "Inversión, alcance y compras de las campañas de Meta Ads."
            : "Alcance, impresiones y clics de las campañas de Meta Ads."
        }
        fuentes={[{ nombre: "Meta Ads", actualizacion: actualizacion.metaAds ?? null }]}
      />

      {completa ? (
        <div className="flex flex-col gap-3">
          <h3 className="font-medium text-muted-foreground text-sm">Inversión y resultados</h3>
          <RejillaKpis periodo={periodo} moneda={moneda} kpis={inversion} />
        </div>
      ) : null}
      <div className="flex flex-col gap-3">
        {completa ? (
          <h3 className="font-medium text-muted-foreground text-sm">Entrega y eficiencia</h3>
        ) : null}
        <RejillaKpis periodo={periodo} moneda={moneda} kpis={entrega} />
      </div>

      {anuncios.evolucion ? (
        <GraficosEvolucion
          series={anuncios.evolucion}
          mesParcial={periodo.mesParcial}
          moneda={moneda}
        />
      ) : null}

      {anuncios.campanas ? (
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
      ) : null}
    </section>
  );
}
