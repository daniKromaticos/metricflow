import { Badge } from "@/components/ui/badge";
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
import {
  formatearEntero,
  formatearMotor,
  formatearPorcentaje,
  formatearPosicion,
  rutaDeUrl,
} from "./formato";
import { GraficosEvolucion } from "./graficos-evolucion";
import { EncabezadoSeccion, Panel, SeccionSinConectar, SinDatos } from "./seccion";
import { RejillaKpis } from "./tarjeta-kpi";

/** 5. GEO: visibilidad de la marca en motores de IA (ChatGPT, Gemini, Perplexity, Copilot). */
export function SeccionGeo({
  tablero,
  puedeConectar = true,
}: {
  tablero: TableroCliente;
  puedeConectar?: boolean;
}) {
  const { geo, periodo, actualizacion } = tablero;
  if (!geo)
    return (
      <SeccionSinConectar
        titulo="GEO"
        fuente="El monitoreo de motores de IA"
        slugCliente={puedeConectar ? tablero.cliente.slug : undefined}
        paraCliente={!puedeConectar}
      />
    );
  const k = geo.kpis;
  return (
    <section aria-labelledby="titulo-geo" className="flex flex-col gap-6">
      <EncabezadoSeccion
        id="titulo-geo"
        titulo="GEO"
        descripcion={`Presencia de ${geo.marca} en las respuestas de motores de IA.`}
        fuentes={[{ nombre: "Monitoreo de IA", actualizacion: actualizacion.geo }]}
      />
      <RejillaKpis
        periodo={periodo}
        kpis={[k.menciones, k.comoFuente, k.consultasConMarca, k.cuotaDeVoz]}
      />
      <GraficosEvolucion
        titulo="Evolución de la visibilidad"
        series={geo.evolucion}
        mesParcial={periodo.mesParcial}
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel
          titulo="Desglose por motor"
          descripcion="Menciones, apariciones como fuente y consultas"
        >
          {geo.porMotor.length === 0 ? (
            <SinDatos />
          ) : (
            <Table>
              <caption className="sr-only">Desglose por motor de IA</caption>
              <TableHeader>
                <TableRow>
                  <TableHead>Motor</TableHead>
                  <TableHead className="text-right">Menciones</TableHead>
                  <TableHead className="text-right">Como fuente</TableHead>
                  <TableHead className="text-right">Consultas</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {geo.porMotor.map((m) => (
                  <TableRow key={m.motor}>
                    <TableCell className="font-medium">{formatearMotor(m.motor)}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatearEntero(m.menciones)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatearEntero(m.comoFuente)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatearEntero(m.consultas)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Panel>
        <Panel titulo="Comparación con competidores" descripcion="Menciones y cuota de voz">
          {geo.competidores.length === 0 ? (
            <SinDatos />
          ) : (
            <Barras
              filas={geo.competidores.map((c) => ({
                etiqueta: c.esCliente ? `${c.marca} (cliente)` : c.marca,
                valor: c.menciones,
                texto: `${formatearEntero(c.menciones)} menciones`,
                detalle: formatearPorcentaje(c.cuota),
                destacada: c.esCliente,
              }))}
            />
          )}
        </Panel>
      </div>

      <Panel titulo="Consultas donde aparece la marca" descripcion="Top por menciones">
        {geo.consultas.length === 0 ? (
          <SinDatos />
        ) : (
          <Table>
            <caption className="sr-only">Consultas donde aparece la marca</caption>
            <TableHeader>
              <TableRow>
                <TableHead>Consulta</TableHead>
                <TableHead>Motores</TableHead>
                <TableHead className="text-right">Menciones</TableHead>
                <TableHead className="text-right">Como fuente</TableHead>
                <TableHead className="text-right">Posición media</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {geo.consultas.map((c) => (
                <TableRow key={c.consulta}>
                  <TableCell className="max-w-[22rem] whitespace-normal font-medium">
                    {c.consulta}
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1">
                      {c.motores.map((m) => (
                        <Badge key={m} variant="outline">
                          {formatearMotor(m)}
                        </Badge>
                      ))}
                    </div>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatearEntero(c.menciones)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatearEntero(c.comoFuente)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {c.posicionMedia === null ? "—" : formatearPosicion(c.posicionMedia)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Panel>

      <Panel
        titulo="URLs citadas"
        descripcion="Páginas de la marca que los motores usan como fuente"
      >
        {geo.urlsCitadas.length === 0 ? (
          <SinDatos />
        ) : (
          <Table>
            <caption className="sr-only">URLs de la marca citadas por motores de IA</caption>
            <TableHeader>
              <TableRow>
                <TableHead>URL</TableHead>
                <TableHead>Motores</TableHead>
                <TableHead className="text-right">Citas</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {geo.urlsCitadas.map((u) => (
                <TableRow key={u.url}>
                  <TableCell className="max-w-[24rem] truncate" title={u.url}>
                    {rutaDeUrl(u.url)}
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1">
                      {u.motores.map((m) => (
                        <Badge key={m} variant="outline">
                          {formatearMotor(m)}
                        </Badge>
                      ))}
                    </div>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatearEntero(u.veces)}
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
