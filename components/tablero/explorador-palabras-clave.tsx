"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { PalabraClave } from "@/lib/contracts";
import { GraficoLineas } from "./grafico-lineas";
import { formatearEntero, formatearPorcentaje, formatearPosicion, rutaDeUrl } from "./formato";
import { filasDeSeriesMensuales } from "./series";
import { Variacion } from "./variacion";

const FILAS_INICIALES = 10;

/**
 * Ranking de palabras clave con detalle: al seleccionar una se ven su evolución y sus URLs.
 * Estado local mínimo (la palabra elegida); todos los datos vienen calculados en el contrato.
 */
export function ExploradorPalabrasClave({
  palabras,
  mesParcial,
}: {
  palabras: PalabraClave[];
  mesParcial: string;
}) {
  const [elegida, setElegida] = useState(palabras[0]?.consulta ?? null);
  const [verTodas, setVerTodas] = useState(false);
  const panel = useRef<HTMLDivElement>(null);

  if (palabras.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Palabras clave</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="py-6 text-center text-sm text-muted-foreground">
            Todavía no hay palabras clave con clics en este periodo.
          </p>
        </CardContent>
      </Card>
    );
  }

  const detalle = palabras.find((p) => p.consulta === elegida) ?? palabras[0];
  if (!detalle) return null;
  const visibles = verTodas ? palabras : palabras.slice(0, FILAS_INICIALES);

  function elegir(consulta: string) {
    setElegida(consulta);
    panel.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  return (
    <div className="flex flex-col gap-4">
      <div ref={panel} className="scroll-mt-4">
        <Card aria-live="polite">
          <CardHeader>
            <CardTitle>Rendimiento de «{detalle.consulta}»</CardTitle>
            <CardDescription>
              Posición media {formatearPosicion(detalle.posicion)} ·{" "}
              {formatearEntero(detalle.clics)} clics · {formatearEntero(detalle.impresiones)}{" "}
              impresiones
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-6">
            {detalle.serie.length > 0 ? (
              <div className="grid gap-6 lg:grid-cols-2">
                {detalle.serie.map((serie) => (
                  <div key={serie.clave} className="flex flex-col gap-2">
                    <h4 className="text-sm font-medium">{serie.etiqueta}</h4>
                    <GraficoLineas
                      titulo={`${serie.etiqueta} de «${detalle.consulta}» por mes`}
                      series={[{ clave: serie.clave, etiqueta: serie.etiqueta }]}
                      filas={filasDeSeriesMensuales([serie])}
                      formato={serie.formato}
                      mesParcial={mesParcial}
                      invertido={serie.formato === "posicion"}
                      alto={200}
                    />
                  </div>
                ))}
              </div>
            ) : null}
            <div className="flex flex-col gap-2">
              <h4 className="text-sm font-medium">URLs que posicionan para esta palabra</h4>
              {detalle.urls.length === 0 ? (
                <p className="text-sm text-muted-foreground">No hay URLs registradas.</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>URL</TableHead>
                      <TableHead className="text-right">Clics</TableHead>
                      <TableHead className="text-right">Impresiones</TableHead>
                      <TableHead className="text-right">Posición</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {detalle.urls.map((u) => (
                      <TableRow key={u.url}>
                        <TableCell className="max-w-[22rem] truncate" title={u.url}>
                          {rutaDeUrl(u.url)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {formatearEntero(u.clics)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {formatearEntero(u.impresiones)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {formatearPosicion(u.posicion)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Ranking de palabras clave</CardTitle>
          <CardDescription>
            Ordenadas por clics. Elige una para ver su evolución y sus URLs.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <Table>
            <caption className="sr-only">Palabras clave por clics</caption>
            <TableHeader>
              <TableRow>
                <TableHead>Palabra clave</TableHead>
                <TableHead className="text-right">Clics</TableHead>
                <TableHead className="text-right">Impresiones</TableHead>
                <TableHead className="text-right">CTR</TableHead>
                <TableHead className="text-right">Posición</TableHead>
                <TableHead className="text-right">Cambio</TableHead>
                <TableHead>URL asociada</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visibles.map((p) => {
                const activa = p.consulta === detalle.consulta;
                return (
                  <TableRow key={p.consulta} data-state={activa ? "selected" : undefined}>
                    <TableCell className="font-medium">
                      <Button
                        variant="link"
                        className="h-auto p-0 text-left font-medium whitespace-normal"
                        aria-pressed={activa}
                        onClick={() => elegir(p.consulta)}
                      >
                        {p.consulta}
                      </Button>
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
                    <TableCell className="text-right">
                      <Variacion
                        variacion={p.variacionPosicion}
                        mejorSiBaja
                        absoluta
                        className="justify-end"
                      />
                    </TableCell>
                    <TableCell
                      className="max-w-[16rem] truncate"
                      title={p.urlPrincipal ?? undefined}
                    >
                      {p.urlPrincipal ? rutaDeUrl(p.urlPrincipal) : "—"}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          {palabras.length > FILAS_INICIALES ? (
            <Button
              variant="outline"
              size="sm"
              className="self-center"
              onClick={() => setVerTodas((v) => !v)}
            >
              {verTodas ? "Mostrar menos" : `Mostrar las ${palabras.length} palabras clave`}
            </Button>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
