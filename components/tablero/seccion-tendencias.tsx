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
import { formatearEntero } from "./formato";
import { GraficoLineas } from "./grafico-lineas";
import { EncabezadoSeccion, Panel, SeccionSinConectar, SinDatos } from "./seccion";
import { filasDeInteres } from "./series";

/** 4. Tendencias (Google Trends). Los valores de interés son relativos (0 a 100). */
export function SeccionTendencias({
  tablero,
  puedeConectar = true,
}: {
  tablero: TableroCliente;
  puedeConectar?: boolean;
}) {
  const { tendencias, actualizacion } = tablero;
  if (!tendencias)
    return (
      <SeccionSinConectar
        titulo="Tendencias"
        fuente="Google Trends"
        slugCliente={puedeConectar ? tablero.cliente.slug : undefined}
        paraCliente={!puedeConectar}
      />
    );

  const series = tendencias.terminos.map((t) => ({ clave: t, etiqueta: t }));
  const region = tendencias.geo === "" ? "todo el mundo" : tendencias.geo;
  // Regiones agrupadas por término (el contrato las entrega planas).
  const regionesPorTermino = tendencias.terminos
    .map((termino) => ({
      termino,
      filas: tendencias.regiones.filter((r) => r.termino === termino),
    }))
    .filter((g) => g.filas.length > 0);

  return (
    <section aria-labelledby="titulo-tendencias" className="flex flex-col gap-6">
      <EncabezadoSeccion
        id="titulo-tendencias"
        titulo="Tendencias"
        descripcion={`Interés de búsqueda en Google Trends (${region}). Es una escala relativa de 0 a 100, no un volumen de búsquedas.`}
        fuentes={[{ nombre: "Google Trends", actualizacion: actualizacion.trends }]}
      />

      <Panel
        titulo="Interés de búsqueda en el tiempo"
        descripcion="Comparación entre los términos seguidos"
      >
        {tendencias.interes.length === 0 ? (
          <SinDatos />
        ) : (
          <GraficoLineas
            titulo="Interés de búsqueda por término"
            series={series}
            filas={filasDeInteres(tendencias.interes, tendencias.terminos)}
            formato="entero"
            alto={280}
          />
        )}
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel
          titulo="Comparación entre términos"
          descripcion="Interés medio en el periodo (0 a 100)"
        >
          {tendencias.comparacion.length === 0 ? (
            <SinDatos />
          ) : (
            <Barras
              filas={tendencias.comparacion.map((c) => ({
                etiqueta: c.termino,
                valor: c.interesMedio,
                texto: formatearEntero(c.interesMedio),
              }))}
            />
          )}
        </Panel>
        <Panel
          titulo="Tendencias en crecimiento"
          descripcion="Consultas relacionadas que más suben"
        >
          {tendencias.enAlza.length === 0 ? (
            <SinDatos />
          ) : (
            <Table>
              <caption className="sr-only">Consultas relacionadas en crecimiento</caption>
              <TableHeader>
                <TableRow>
                  <TableHead>Consulta</TableHead>
                  <TableHead>Término</TableHead>
                  <TableHead className="text-right">Crecimiento</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {tendencias.enAlza.map((e) => (
                  <TableRow key={`${e.termino}-${e.consulta}`}>
                    <TableCell className="font-medium">{e.consulta}</TableCell>
                    <TableCell className="text-muted-foreground">{e.termino}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {e.explosiva ? (
                        <Badge variant="secondary">Explosiva</Badge>
                      ) : (
                        `+${formatearEntero(e.crecimiento)} %`
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Panel>
      </div>

      <Panel
        titulo="Búsquedas relacionadas"
        descripcion="Las más frecuentes junto a cada término (0 a 100)"
      >
        {tendencias.relacionadas.length === 0 ? (
          <SinDatos />
        ) : (
          <Table>
            <caption className="sr-only">Búsquedas relacionadas</caption>
            <TableHeader>
              <TableRow>
                <TableHead>Búsqueda</TableHead>
                <TableHead>Término</TableHead>
                <TableHead className="text-right">Interés</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {tendencias.relacionadas.map((r) => (
                <TableRow key={`${r.termino}-${r.consulta}`}>
                  <TableCell className="font-medium">{r.consulta}</TableCell>
                  <TableCell className="text-muted-foreground">{r.termino}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatearEntero(r.valor)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Panel>

      <section aria-labelledby="titulo-regiones" className="flex flex-col gap-3">
        <h3 id="titulo-regiones" className="text-base font-medium">
          Interés por regiones
        </h3>
        {regionesPorTermino.length === 0 ? (
          <Panel titulo="Sin datos regionales">
            <SinDatos />
          </Panel>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {regionesPorTermino.map((g, i) => (
              <Panel key={g.termino} titulo={g.termino} descripcion="Interés relativo por región">
                <Barras
                  color={`var(--serie-${(i % 5) + 1})`}
                  filas={g.filas.map((r) => ({
                    etiqueta: r.region,
                    valor: r.interes,
                    texto: formatearEntero(r.interes),
                  }))}
                />
              </Panel>
            ))}
          </div>
        )}
      </section>
    </section>
  );
}
