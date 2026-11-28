import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { TableroCliente } from "@/lib/contracts";
import { formatearDecimal, formatearEntero, formatearMoneda, formatearPorcentaje } from "./formato";
import { GraficosEvolucion } from "./graficos-evolucion";
import { EncabezadoSeccion, Panel, SeccionSinConectar, SinDatos } from "./seccion";
import { RejillaKpis } from "./tarjeta-kpi";

const SIN_VALOR = "—";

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
  // Un ratio nulo significa que su divisor fue 0 en el periodo: no hay valor que mostrar.
  const ratio = (valor: number | null, formatear: (n: number) => string) =>
    valor === null ? SIN_VALOR : formatear(valor);

  return (
    <section aria-labelledby="titulo-anuncios" className="flex flex-col gap-6">
      <EncabezadoSeccion
        id="titulo-anuncios"
        titulo="Anuncios"
        descripcion="Inversión, alcance y compras de las campañas de Meta Ads."
        fuentes={[{ nombre: "Meta Ads", actualizacion: actualizacion.metaAds ?? null }]}
      />

      <div className="flex flex-col gap-3">
        <h3 className="text-sm font-medium text-muted-foreground">Inversión y resultados</h3>
        <RejillaKpis
          periodo={periodo}
          moneda={moneda}
          kpis={[k.gasto, k.compras, k.valorCompras, k.roas, k.costePorCompra]}
        />
      </div>
      <div className="flex flex-col gap-3">
        <h3 className="text-sm font-medium text-muted-foreground">Entrega y eficiencia</h3>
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

      <Panel titulo="Campañas" descripcion="Top 20 por gasto en el periodo">
        {anuncios.campanas.length === 0 ? (
          <SinDatos texto="Ninguna campaña tuvo actividad en este periodo." />
        ) : (
          <Table>
            <caption className="sr-only">Campañas de Meta Ads del periodo</caption>
            <TableHeader>
              <TableRow>
                <TableHead>Campaña</TableHead>
                <TableHead className="text-right">Gasto</TableHead>
                <TableHead className="text-right">Impresiones</TableHead>
                <TableHead className="text-right">Clics</TableHead>
                <TableHead className="text-right">CTR</TableHead>
                <TableHead className="text-right">Compras</TableHead>
                <TableHead className="text-right">Valor</TableHead>
                <TableHead className="text-right">ROAS</TableHead>
                <TableHead className="text-right">Coste por compra</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {anuncios.campanas.map((c) => (
                <TableRow key={c.campanaId}>
                  <TableCell className="max-w-[20rem]">
                    <span className="block truncate font-medium" title={c.campana}>
                      {c.campana}
                    </span>
                    {c.objetivo ? (
                      <span
                        className="block truncate text-xs text-muted-foreground"
                        title={c.objetivo}
                      >
                        {c.objetivo}
                      </span>
                    ) : null}
                  </TableCell>
                  <TableCell className="text-right tabular-nums whitespace-nowrap">
                    {formatearMoneda(c.gasto, moneda)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatearEntero(c.impresiones)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatearEntero(c.clicsEnlace)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {ratio(c.ctr, formatearPorcentaje)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatearEntero(c.compras)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums whitespace-nowrap">
                    {formatearMoneda(c.valorCompras, moneda)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {ratio(c.roas, formatearDecimal)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums whitespace-nowrap">
                    {ratio(c.costePorCompra, (n) => formatearMoneda(n, moneda))}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Panel>
    </section>
  );
}
