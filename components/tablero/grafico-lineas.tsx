"use client";

import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceDot,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { FormatoValor } from "@/lib/contracts";
import { formatearValor, formatearValorEje } from "./formato";
import type { FilaGrafico } from "./series";

export type SerieGrafico = { clave: string; etiqueta: string };

const COLORES = [
  "var(--serie-1)",
  "var(--serie-2)",
  "var(--serie-3)",
  "var(--serie-4)",
  "var(--serie-5)",
];

type Props = {
  /** Resumen accesible del gráfico (se enlaza como nombre del gráfico). */
  titulo: string;
  series: SerieGrafico[];
  filas: FilaGrafico[];
  formato: FormatoValor;
  moneda?: string;
  /** Clave `x` de la fila del mes en curso (incompleto). Solo con una serie. */
  mesParcial?: string;
  /** Eje Y invertido: para la posición media, menor es mejor y va arriba. */
  invertido?: boolean;
  alto?: number;
};

function color(indice: number): string {
  return COLORES[indice % COLORES.length] ?? COLORES[0]!;
}

function numero(valor: string | number | undefined): number | null {
  return typeof valor === "number" ? valor : null;
}

/**
 * Gráfico de líneas con tooltip, leyenda (≥2 series), mes parcial marcado y tabla alternativa.
 * Una sola escala en el eje Y: no mezclar series de magnitudes distintas aquí.
 */
export function GraficoLineas({
  titulo,
  series,
  filas,
  formato,
  moneda,
  mesParcial,
  invertido = false,
  alto = 240,
}: Props) {
  const indiceParcial = mesParcial ? filas.findIndex((f) => f.x === mesParcial) : -1;
  const marcaParcial = indiceParcial > 0 && series.length === 1;
  const clave = series[0]?.clave ?? "";

  // Con mes parcial, el último tramo se dibuja aparte (discontinuo) y su punto queda hueco.
  const datos = filas.map((fila, i) => {
    if (!marcaParcial) return fila;
    const real = fila[clave];
    return {
      ...fila,
      [clave]: i === indiceParcial ? undefined : real,
      parcial: i === indiceParcial || i === indiceParcial - 1 ? real : undefined,
    };
  });

  const filaParcial = marcaParcial ? filas[indiceParcial] : undefined;
  const valorParcial = filaParcial ? numero(filaParcial[clave]) : null;
  const resumen = describir(titulo, series, filas, formato, moneda, marcaParcial);

  return (
    <figure className="flex flex-col gap-3">
      {series.length > 1 ? (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm" aria-label="Leyenda">
          {series.map((s, i) => (
            <li key={s.clave} className="flex items-center gap-1.5">
              <span
                className="size-2.5 rounded-full"
                style={{ backgroundColor: color(i) }}
                aria-hidden="true"
              />
              {s.etiqueta}
            </li>
          ))}
        </ul>
      ) : null}
      <div role="img" aria-label={resumen} style={{ height: alto }}>
        <ResponsiveContainer
          width="100%"
          height="100%"
          initialDimension={{ width: 520, height: alto }}
        >
          <LineChart data={datos} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis
              dataKey="etiqueta"
              tickLine={false}
              axisLine={false}
              tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
              minTickGap={24}
            />
            <YAxis
              width={56}
              tickLine={false}
              axisLine={false}
              tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
              tickFormatter={(v: number) => formatearValorEje(v, formato)}
              reversed={invertido}
              domain={invertido ? ["dataMin - 1", "dataMax + 1"] : [0, "auto"]}
            />
            <Tooltip
              cursor={{ stroke: "var(--muted-foreground)", strokeDasharray: "3 3" }}
              content={
                <TooltipGrafico
                  series={series}
                  filas={filas}
                  formato={formato}
                  moneda={moneda}
                  mesParcial={marcaParcial ? mesParcial : undefined}
                />
              }
            />
            {series.map((s, i) => (
              <Line
                key={s.clave}
                type="monotone"
                dataKey={s.clave}
                name={s.etiqueta}
                stroke={color(i)}
                strokeWidth={2}
                dot={false}
                activeDot={{ r: 4, stroke: "var(--card)", strokeWidth: 2 }}
                isAnimationActive={false}
                connectNulls={false}
              />
            ))}
            {marcaParcial ? (
              <Line
                type="monotone"
                dataKey="parcial"
                stroke={color(0)}
                strokeWidth={2}
                strokeDasharray="4 4"
                dot={false}
                activeDot={false}
                isAnimationActive={false}
                legendType="none"
                tooltipType="none"
              />
            ) : null}
            {filaParcial && valorParcial !== null ? (
              <ReferenceDot
                x={filaParcial.etiqueta}
                y={valorParcial}
                r={4}
                fill="var(--card)"
                stroke={color(0)}
                strokeWidth={2}
                ifOverflow="visible"
              />
            ) : null}
          </LineChart>
        </ResponsiveContainer>
      </div>
      {filaParcial ? (
        <figcaption className="text-xs text-muted-foreground">
          El último punto ({filaParcial.etiqueta}) es parcial: el mes sigue en curso.
        </figcaption>
      ) : null}
      <details className="text-sm">
        <summary className="cursor-pointer text-muted-foreground hover:text-foreground">
          Ver como tabla
        </summary>
        <div className="mt-2 max-h-64 overflow-auto">
          <table className="w-full text-sm">
            <caption className="sr-only">{titulo}</caption>
            <thead>
              <tr className="border-b text-left">
                <th scope="col" className="py-1 pr-3 font-medium">
                  Periodo
                </th>
                {series.map((s) => (
                  <th key={s.clave} scope="col" className="px-2 py-1 text-right font-medium">
                    {s.etiqueta}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filas.map((fila) => (
                <tr key={fila.x} className="border-b last:border-0">
                  <th scope="row" className="py-1 pr-3 text-left font-normal">
                    {fila.etiqueta}
                    {fila.x === mesParcial ? " (parcial)" : ""}
                  </th>
                  {series.map((s) => {
                    const v = numero(fila[s.clave]);
                    return (
                      <td key={s.clave} className="px-2 py-1 text-right tabular-nums">
                        {v === null ? "—" : formatearValor(v, formato, moneda)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}

function describir(
  titulo: string,
  series: SerieGrafico[],
  filas: FilaGrafico[],
  formato: FormatoValor,
  moneda: string | undefined,
  conParcial: boolean,
): string {
  const primera = filas[0];
  const ultima = filas[filas.length - 1];
  if (!primera || !ultima) return `${titulo}: sin datos.`;
  const partes = series.map((s) => {
    const a = numero(primera[s.clave]);
    const b = numero(ultima[s.clave]);
    if (a === null || b === null) return s.etiqueta;
    return `${s.etiqueta}: de ${formatearValor(a, formato, moneda)} en ${primera.etiqueta} a ${formatearValor(b, formato, moneda)} en ${ultima.etiqueta}`;
  });
  return `${titulo}. ${partes.join("; ")}.${conParcial ? " El último mes es parcial." : ""}`;
}

function TooltipGrafico({
  active,
  label,
  series,
  filas,
  formato,
  moneda,
  mesParcial,
}: {
  active?: boolean;
  label?: string | number;
  series: SerieGrafico[];
  filas: FilaGrafico[];
  formato: FormatoValor;
  moneda?: string;
  mesParcial?: string;
}) {
  if (!active) return null;
  const fila = filas.find((f) => f.etiqueta === label);
  if (!fila) return null;
  return (
    <div className="rounded-lg border bg-popover px-3 py-2 text-sm text-popover-foreground shadow-md">
      <p className="mb-1 font-medium">
        {fila.etiqueta}
        {fila.x === mesParcial ? " (parcial)" : ""}
      </p>
      <ul className="flex flex-col gap-0.5">
        {series.map((s, i) => {
          const v = numero(fila[s.clave]);
          return (
            <li key={s.clave} className="flex items-center gap-2">
              <span
                className="size-2.5 rounded-full"
                style={{ backgroundColor: color(i) }}
                aria-hidden="true"
              />
              <span className="text-muted-foreground">{s.etiqueta}</span>
              <span className="ml-auto pl-3 font-medium tabular-nums">
                {v === null ? "—" : formatearValor(v, formato, moneda)}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
