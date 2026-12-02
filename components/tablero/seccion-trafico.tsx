import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { TableroCliente } from "@/lib/contracts";
import { Barras } from "./barras";
import { formatearDuracion, formatearEntero, formatearPorcentaje } from "./formato";
import { EmbudoEcommerce } from "./embudo-ecommerce";
import { GraficosEvolucionPeriodo } from "./graficos-evolucion";
import { EncabezadoSeccion, Panel, SeccionSinConectar, SinDatos } from "./seccion";
import { DesplazarAlAncla } from "./anclas";
import { RejillaKpis, type KpiConAncla } from "./tarjeta-kpi";

const conAncla = (kpi: KpiConAncla | undefined, ...anclas: string[]) =>
  kpi ? { ...kpi, anclas } : undefined;

/** 3. Tráfico web (Google Analytics 4). */
export function SeccionTrafico({
  tablero,
  puedeConectar = true,
}: {
  tablero: TableroCliente;
  puedeConectar?: boolean;
}) {
  const { trafico, periodo, actualizacion } = tablero;
  if (!trafico)
    return (
      <SeccionSinConectar
        titulo="Tráfico web"
        fuente="Google Analytics"
        slugCliente={puedeConectar ? tablero.cliente.slug : undefined}
        paraCliente={!puedeConectar}
      />
    );
  const k = trafico.kpis;
  const conTiempoMedio = trafico.paginas.some((p) => p.tiempoMedioSeg !== undefined);
  return (
    <section aria-labelledby="titulo-trafico" className="flex flex-col gap-6">
      <DesplazarAlAncla />
      <EncabezadoSeccion
        id="titulo-trafico"
        titulo="Tráfico web"
        descripcion="Visitas e interacción del sitio según Google Analytics."
        fuentes={[{ nombre: "Google Analytics", actualizacion: actualizacion.ga4 }]}
      />
      <RejillaKpis
        periodo={periodo}
        moneda={trafico.moneda}
        kpis={(
          [
            conAncla(k.usuarios, "usuarios"),
            conAncla(k.sesiones, "sesiones"),
            conAncla(k.usuariosNuevos, "usuariosNuevos"),
            // Los usuarios orgánicos no tienen tarjeta propia: apuntan a la de sesiones orgánicas.
            conAncla(k.sesionesOrganicas, "sesionesOrganicas", "usuariosOrganicos"),
            k.tiempoInteraccionMedio,
            k.conversiones,
            conAncla(k.ingresos, "ingresos"),
          ] as (KpiConAncla | undefined)[]
        ).filter((kpi): kpi is KpiConAncla => kpi !== undefined)}
      />
      <EmbudoEcommerce kpis={k} moneda={trafico.moneda} />
      <GraficosEvolucionPeriodo series={trafico.evolucion} moneda={trafico.moneda} />

      <div className="grid gap-4 lg:grid-cols-5">
        <Panel
          titulo="Canales"
          descripcion="Sesiones por canal de adquisición"
          className="lg:col-span-2"
        >
          {trafico.canales.length === 0 ? (
            <SinDatos />
          ) : (
            <Barras
              filas={trafico.canales.map((c) => ({
                etiqueta: c.canal,
                valor: c.sesiones,
                texto: `${formatearEntero(c.sesiones)} sesiones`,
                detalle: formatearPorcentaje(c.proporcion),
              }))}
            />
          )}
        </Panel>
        <Panel
          titulo="Páginas más visitadas"
          descripcion="Top por vistas"
          className="lg:col-span-3"
        >
          {trafico.paginas.length === 0 ? (
            <SinDatos
              texto={
                periodo.personalizado
                  ? "Las páginas más visitadas solo están disponibles para los últimos 28 días; elige ese periodo para verlas."
                  : periodo.preset && periodo.preset !== "28d"
                    ? "Las páginas más visitadas solo están disponibles para los últimos 28 días."
                    : undefined
              }
            />
          ) : (
            <Table>
              <caption className="sr-only">Páginas más visitadas</caption>
              <TableHeader>
                <TableRow>
                  <TableHead>Página</TableHead>
                  <TableHead className="text-right">Vistas</TableHead>
                  <TableHead className="text-right">Usuarios</TableHead>
                  {conTiempoMedio ? (
                    <TableHead className="text-right">Tiempo medio</TableHead>
                  ) : null}
                </TableRow>
              </TableHeader>
              <TableBody>
                {trafico.paginas.map((p) => (
                  <TableRow key={p.ruta}>
                    <TableCell className="max-w-[20rem]">
                      <span className="block truncate font-medium" title={p.titulo}>
                        {p.titulo}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground" title={p.ruta}>
                        {p.ruta}
                      </span>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatearEntero(p.vistas)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatearEntero(p.usuarios)}
                    </TableCell>
                    {conTiempoMedio ? (
                      <TableCell className="text-right tabular-nums whitespace-nowrap">
                        {p.tiempoMedioSeg === undefined ? "—" : formatearDuracion(p.tiempoMedioSeg)}
                      </TableCell>
                    ) : null}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Panel>
      </div>
    </section>
  );
}
