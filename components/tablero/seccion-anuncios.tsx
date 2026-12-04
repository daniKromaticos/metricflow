import type { Kpi, TableroCliente } from "@/lib/contracts";
import { GraficosEvolucion } from "./graficos-evolucion";
import { EncabezadoSeccion, SeccionSinConectar } from "./seccion";
import { PanelCampanasAnuncios } from "./panel-campanas-anuncios";
import { DesplazarAlAncla } from "./anclas";
import { RejillaKpis, type KpiConAncla } from "./tarjeta-kpi";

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
  const definidos = (kpis: (KpiConAncla | undefined)[]) =>
    kpis.filter((x): x is KpiConAncla => x !== undefined);
  const ancla = (kpi: Kpi, clave: string): KpiConAncla => ({ ...kpi, anclas: [clave] });
  const inversion = definidos([k.gasto, k.compras, k.valorCompras, k.roas, k.costePorCompra]);
  const entrega = definidos([
    ancla(k.alcance, "alcance"),
    ancla(k.impresiones, "impresiones"),
    ancla(k.clicsEnlace, "clicsEnlace"),
    k.ctr,
    k.cpc,
    k.cpm,
  ]);
  const completa = inversion.length > 0;
  return (
    <section aria-labelledby="titulo-anuncios" className="flex flex-col gap-6">
      <DesplazarAlAncla />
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

      {anuncios.campanas || anuncios.tablaAnuncios ? (
        <PanelCampanasAnuncios
          campanas={anuncios.campanas}
          totales={anuncios.totalesCampanas}
          tablaAnuncios={anuncios.tablaAnuncios}
          tablaAnunciosDisponible={anuncios.tablaAnunciosDisponible}
          motivoSinTabla={anuncios.motivoSinTablaAnuncios}
          cobertura={anuncios.coberturaAnunciosDiario}
          moneda={moneda}
          presupuestoVisible={anuncios.presupuestoVisible === true}
        />
      ) : null}
    </section>
  );
}
