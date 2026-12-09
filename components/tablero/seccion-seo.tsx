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
import { ExploradorPalabrasClave } from "./explorador-palabras-clave";
import {
  formatearDispositivo,
  formatearEntero,
  formatearPais,
  formatearPorcentaje,
  formatearPosicion,
  rutaDeUrl,
} from "./formato";
import { GraficosEvolucion } from "./graficos-evolucion";
import { EncabezadoSeccion, Panel, SeccionSinConectar, SinDatos } from "./seccion";
import { DesplazarAlAncla } from "./anclas";
import { RejillaKpis } from "./tarjeta-kpi";

/** 2. Posicionamiento en Google (Search Console). */
export function SeccionSeo({
  tablero,
  puedeConectar = true,
}: {
  tablero: TableroCliente;
  puedeConectar?: boolean;
}) {
  const { seo, periodo, actualizacion } = tablero;
  if (!seo)
    return (
      <SeccionSinConectar
        titulo="Posicionamiento en Google"
        fuente="Search Console"
        slugCliente={puedeConectar ? tablero.cliente.slug : undefined}
        paraCliente={!puedeConectar}
      />
    );
  const k = seo.kpis;
  return (
    <section aria-labelledby="titulo-seo" className="flex flex-col gap-6">
      <DesplazarAlAncla />
      <EncabezadoSeccion
        id="titulo-seo"
        titulo="Posicionamiento en Google"
        descripcion="Cómo aparece el sitio en los resultados de búsqueda de Google."
        fuentes={[{ nombre: "Search Console", actualizacion: actualizacion.gsc }]}
      />
      <RejillaKpis
        periodo={periodo}
        kpis={[
          { ...k.clics, anclas: ["clicsOrganicos"] },
          { ...k.impresiones, anclas: ["impresiones"] },
          { ...k.ctr, anclas: ["ctr"] },
          { ...k.posicionMedia, anclas: ["posicionMedia"] },
        ]}
      />
      <GraficosEvolucion series={seo.evolucion} mesParcial={periodo.mesParcial} />
      <ExploradorPalabrasClave palabras={seo.palabrasClave} mesParcial={periodo.mesParcial} />

      <Panel titulo="Páginas más posicionadas" descripcion="Top por clics">
        {seo.paginas.length === 0 ? (
          <SinDatos />
        ) : (
          <Table>
            <caption className="sr-only">Páginas por clics en Google</caption>
            <TableHeader>
              <TableRow>
                <TableHead>Página</TableHead>
                <TableHead className="text-right">Clics</TableHead>
                <TableHead className="text-right">Impresiones</TableHead>
                <TableHead className="text-right">CTR</TableHead>
                <TableHead className="text-right">Posición</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {seo.paginas.map((p) => (
                <TableRow key={p.url}>
                  <TableCell className="max-w-[24rem] truncate" title={p.url}>
                    {rutaDeUrl(p.url)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatearEntero(p.clics)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatearEntero(p.impresiones)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatearPorcentaje(p.ctr)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatearPosicion(p.posicion)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel titulo="Países" descripcion="Clics por país (top 10)">
          {seo.paises.length === 0 ? (
            <SinDatos />
          ) : (
            <Barras
              filas={seo.paises.map((p) => ({
                etiqueta: formatearPais(p.pais),
                valor: p.clics,
                texto: `${formatearEntero(p.clics)} clics`,
                detalle: `${formatearEntero(p.impresiones)} impr.`,
              }))}
            />
          )}
        </Panel>
        <Panel titulo="Dispositivos" descripcion="Distribución de clics">
          {seo.dispositivos.length === 0 ? (
            <SinDatos />
          ) : (
            <Barras
              color="var(--serie-4)"
              filas={seo.dispositivos.map((d) => ({
                etiqueta: formatearDispositivo(d.dispositivo),
                valor: d.proporcion,
                texto: formatearPorcentaje(d.proporcion),
                detalle: `${formatearEntero(d.clics)} clics`,
              }))}
            />
          )}
        </Panel>
      </div>
    </section>
  );
}
