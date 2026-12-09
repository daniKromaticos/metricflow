"use client";

import { ArrowDown, ArrowUp, ChevronsUpDown } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import type { CampanaAnuncios, MetaEstadoCampana, TotalesCampanas } from "@/lib/contracts";
import { cn } from "@/lib/utils";
import { formatearEntero, formatearMoneda, formatearPorcentaje } from "./formato";

const SIN_VALOR = "—";

export const ESTADOS: Record<MetaEstadoCampana, { texto: string; punto: string }> = {
  activa: { texto: "Activa", punto: "bg-emerald-500" },
  en_pausa: { texto: "En pausa", punto: "bg-muted-foreground/60" },
  archivada: { texto: "Archivada", punto: "border border-muted-foreground/60 bg-transparent" },
  con_problemas: { texto: "Con problemas", punto: "bg-destructive" },
  otro: { texto: "Otro", punto: "bg-amber-500" },
};

type Direccion = "asc" | "desc";
type ClaveOrden =
  | "estado"
  | "campana"
  | "resultados"
  | "costePorResultado"
  | "presupuesto"
  | "gasto"
  | "impresiones"
  | "alcance"
  | "tasaResultados"
  | "clics"
  | "clicsEnlace"
  | "ctrTodos"
  | "visitasPerfilInstagram"
  | "visitasPaginaDestino";

/** Valor por el que se ordena cada columna; null va siempre al final. */
function valorOrden(c: CampanaAnuncios, clave: ClaveOrden): number | string | null {
  switch (clave) {
    case "estado":
      return c.estado ? ESTADOS[c.estado].texto : null;
    case "campana":
      return c.campana;
    case "resultados":
      return c.resultado ? c.resultados : null;
    case "costePorResultado":
      return c.costePorResultado;
    case "presupuesto":
      return c.presupuesto && c.presupuesto.tipo !== "conjuntos" ? c.presupuesto.importe : null;
    default:
      return c[clave];
  }
}

function comparar(a: number | string | null, b: number | string | null, dir: Direccion): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  const base =
    typeof a === "string" || typeof b === "string"
      ? String(a).localeCompare(String(b), "es")
      : a - b;
  return dir === "asc" ? base : -base;
}

type Columna = {
  clave: ClaveOrden;
  titulo: string;
  /** Solo las columnas Estado y Campaña son fijas a la izquierda. */
  numerica: boolean;
};

const COLUMNAS: Columna[] = [
  { clave: "resultados", titulo: "Resultados", numerica: true },
  { clave: "costePorResultado", titulo: "Coste por resultado", numerica: true },
  { clave: "presupuesto", titulo: "Presupuesto", numerica: true },
  { clave: "gasto", titulo: "Importe gastado", numerica: true },
  { clave: "impresiones", titulo: "Impresiones", numerica: true },
  { clave: "alcance", titulo: "Alcance", numerica: true },
  { clave: "tasaResultados", titulo: "Tasa de resultados", numerica: true },
  { clave: "clics", titulo: "Clics (todos)", numerica: true },
  { clave: "clicsEnlace", titulo: "Clics en el enlace", numerica: true },
  { clave: "ctrTodos", titulo: "CTR (todos)", numerica: true },
  { clave: "visitasPerfilInstagram", titulo: "Visitas al perfil de Instagram", numerica: true },
  { clave: "visitasPaginaDestino", titulo: "Visitas a la página de destino", numerica: true },
];

// Celdas fijas: fondo opaco para que el contenido que se desplaza no se transparente.
const ANCHO_ESTADO = "w-[8.5rem] min-w-[8.5rem] max-w-[8.5rem]";
const FIJA_ESTADO = `sticky left-0 ${ANCHO_ESTADO}`;
const FIJA_CAMPANA = "sticky left-[8.5rem] w-[16rem] min-w-[16rem] max-w-[16rem]";
const SOMBRA_FIJA = "shadow-[inset_-1px_0_0_var(--border)]";

function Cifra({ principal, debajo }: { principal: ReactNode; debajo?: ReactNode }) {
  return (
    <div className="flex flex-col items-end leading-tight">
      <span className="tabular-nums">{principal}</span>
      {debajo ? (
        <span className="mt-0.5 max-w-[11rem] truncate text-xs font-normal text-muted-foreground">
          {debajo}
        </span>
      ) : null}
    </div>
  );
}

export function Estado({ estado }: { estado: MetaEstadoCampana | null }) {
  if (!estado) return <span aria-label="Estado desconocido">{SIN_VALOR}</span>;
  const { texto, punto } = ESTADOS[estado];
  return (
    <span className="inline-flex items-center gap-2" aria-label={`Estado: ${texto}`}>
      <span aria-hidden className={cn("size-2 shrink-0 rounded-full", punto)} />
      {texto}
    </span>
  );
}

export function TablaCampanas({
  campanas,
  totales,
  moneda,
  presupuestoVisible,
  onVerAnuncios,
}: {
  campanas: CampanaAnuncios[];
  totales?: TotalesCampanas;
  moneda: string;
  presupuestoVisible?: boolean;
  /** Si llega, el nombre de la campaña es un botón que lleva a sus anuncios. */
  onVerAnuncios?: (campanaId: string) => void;
}) {
  // Orden inicial: el que llega (gasto desc), sin clave activa.
  const [orden, setOrden] = useState<{ clave: ClaveOrden; dir: Direccion } | null>(null);

  const columnas = useMemo(
    () => COLUMNAS.filter((c) => presupuestoVisible || c.clave !== "presupuesto"),
    [presupuestoVisible],
  );

  const filas = useMemo(() => {
    if (!orden) return campanas;
    return [...campanas].sort((a, b) =>
      comparar(valorOrden(a, orden.clave), valorOrden(b, orden.clave), orden.dir),
    );
  }, [campanas, orden]);

  const alternar = (clave: ClaveOrden) =>
    setOrden((actual) =>
      actual?.clave === clave
        ? { clave, dir: actual.dir === "asc" ? "desc" : "asc" }
        : // Texto: A-Z primero; cifras: de mayor a menor primero.
          { clave, dir: clave === "campana" || clave === "estado" ? "asc" : "desc" },
    );

  const moneda_ = (n: number) => formatearMoneda(n, moneda);
  const pct = (n: number | null) => (n === null ? SIN_VALOR : formatearPorcentaje(n));
  const ent = (n: number | null) => (n === null ? SIN_VALOR : formatearEntero(n));

  function cabecera(clave: ClaveOrden, titulo: string, derecha: boolean, extra: string) {
    const activa = orden?.clave === clave;
    const Icono = !activa ? ChevronsUpDown : orden.dir === "asc" ? ArrowUp : ArrowDown;
    return (
      <th
        key={clave}
        scope="col"
        aria-sort={activa ? (orden.dir === "asc" ? "ascending" : "descending") : "none"}
        className={cn(
          "sticky top-0 h-11 border-b bg-card px-3 align-middle text-xs font-medium whitespace-nowrap text-muted-foreground",
          derecha ? "text-right" : "text-left",
          extra,
        )}
      >
        <button
          type="button"
          onClick={() => alternar(clave)}
          className={cn(
            "inline-flex items-center gap-1 rounded-sm hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
            derecha && "flex-row-reverse",
            activa && "text-foreground",
          )}
        >
          {titulo}
          <Icono aria-hidden className={cn("size-3.5", !activa && "opacity-50")} />
        </button>
      </th>
    );
  }

  function celda(c: CampanaAnuncios, clave: ClaveOrden): ReactNode {
    switch (clave) {
      case "resultados":
        return c.resultado ? (
          <Cifra principal={formatearEntero(c.resultados)} debajo={c.resultado.etiqueta} />
        ) : (
          SIN_VALOR
        );
      case "costePorResultado":
        return c.resultado && c.costePorResultado !== null ? (
          <Cifra principal={moneda_(c.costePorResultado)} debajo={c.resultado.etiquetaCoste} />
        ) : (
          SIN_VALOR
        );
      case "presupuesto": {
        const p = c.presupuesto;
        if (!p) return SIN_VALOR;
        if (p.tipo === "diario") return <Cifra principal={moneda_(p.importe)} debajo="Diario" />;
        if (p.tipo === "total")
          return <Cifra principal={moneda_(p.importe)} debajo="Duración total" />;
        return (
          <span
            className="block max-w-[11rem] truncate text-xs text-muted-foreground"
            title="Con el presupuesto del conjunto de anuncios"
          >
            Con el presupuesto del conjunto de anuncios
          </span>
        );
      }
      case "gasto":
        return moneda_(c.gasto);
      case "impresiones":
        return ent(c.impresiones);
      case "alcance":
        return ent(c.alcance);
      case "tasaResultados":
        return pct(c.tasaResultados);
      case "clics":
        return ent(c.clics);
      case "clicsEnlace":
        return ent(c.clicsEnlace);
      case "ctrTodos":
        return pct(c.ctrTodos);
      case "visitasPerfilInstagram":
        return ent(c.visitasPerfilInstagram);
      case "visitasPaginaDestino":
        return ent(c.visitasPaginaDestino);
      default:
        return SIN_VALOR;
    }
  }

  function celdaTotal(t: TotalesCampanas, clave: ClaveOrden): ReactNode {
    switch (clave) {
      case "resultados":
        return t.resultado && t.resultados !== null ? (
          <Cifra principal={formatearEntero(t.resultados)} debajo={t.resultado.etiqueta} />
        ) : (
          <Cifra principal={SIN_VALOR} debajo={t.mixto ? "Conversiones múltiples" : undefined} />
        );
      case "costePorResultado":
        return t.resultado && t.costePorResultado !== null ? (
          <Cifra principal={moneda_(t.costePorResultado)} debajo={t.resultado.etiquetaCoste} />
        ) : (
          <Cifra principal={SIN_VALOR} debajo={t.mixto ? "Conversiones múltiples" : undefined} />
        );
      case "gasto":
        return <Cifra principal={moneda_(t.gasto)} debajo="Gasto total" />;
      case "impresiones":
        return <Cifra principal={ent(t.impresiones)} debajo="Total" />;
      case "alcance":
        return <Cifra principal={ent(t.alcance)} debajo="Personas" />;
      case "clics":
        return <Cifra principal={ent(t.clics)} debajo="Total" />;
      case "clicsEnlace":
        return <Cifra principal={ent(t.clicsEnlace)} debajo="Total" />;
      case "ctrTodos":
        return <Cifra principal={pct(t.ctrTodos)} debajo="Por impresiones" />;
      case "visitasPerfilInstagram":
        return <Cifra principal={ent(t.visitasPerfilInstagram)} debajo="Total" />;
      case "visitasPaginaDestino":
        return <Cifra principal={ent(t.visitasPaginaDestino)} debajo="Total" />;
      default:
        return null;
    }
  }

  return (
    <div
      data-slot="tabla-campanas"
      className="relative max-h-[34rem] w-full overflow-auto rounded-md border"
    >
      <table className="w-max min-w-full border-separate border-spacing-0 text-sm">
        <caption className="sr-only">
          Campañas de Meta Ads del periodo. Pulsa una cabecera para ordenar.
        </caption>
        <thead>
          <tr>
            {cabecera("estado", "Estado", false, cn(FIJA_ESTADO, "z-30"))}
            {cabecera("campana", "Campaña", false, cn(FIJA_CAMPANA, SOMBRA_FIJA, "z-30"))}
            {columnas.map((c) => cabecera(c.clave, c.titulo, true, "z-20"))}
          </tr>
        </thead>
        <tbody>
          {filas.map((c) => (
            <tr key={c.campanaId} className="group">
              <td
                className={cn(
                  FIJA_ESTADO,
                  "z-10 border-b bg-card px-3 py-2.5 whitespace-nowrap group-hover:bg-muted",
                )}
              >
                <Estado estado={c.estado} />
              </td>
              <th
                scope="row"
                className={cn(
                  FIJA_CAMPANA,
                  SOMBRA_FIJA,
                  "z-10 border-b bg-card px-3 py-2.5 text-left font-medium group-hover:bg-muted",
                )}
              >
                {onVerAnuncios ? (
                  <button
                    type="button"
                    onClick={() => onVerAnuncios(c.campanaId)}
                    aria-label={`Ver anuncios de la campaña ${c.campana}`}
                    title={c.campana}
                    className="block max-w-full truncate rounded-sm text-left hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  >
                    {c.campana}
                  </button>
                ) : (
                  <span className="block truncate" title={c.campana}>
                    {c.campana}
                  </span>
                )}
              </th>
              {columnas.map((col) => (
                <td
                  key={col.clave}
                  className="border-b px-3 py-2.5 text-right align-middle whitespace-nowrap group-hover:bg-muted"
                >
                  {celda(c, col.clave)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {totales ? (
          <tfoot>
            <tr>
              <td className={cn(FIJA_ESTADO, "z-10 bg-muted px-3 py-2.5")} />
              <th
                scope="row"
                className={cn(
                  FIJA_CAMPANA,
                  SOMBRA_FIJA,
                  "z-10 bg-muted px-3 py-2.5 text-left font-medium",
                )}
              >
                Resultados de {formatearEntero(totales.numeroCampanas)}{" "}
                {totales.numeroCampanas === 1 ? "campaña" : "campañas"}
              </th>
              {columnas.map((col) => (
                <td
                  key={col.clave}
                  className="bg-muted px-3 py-2.5 text-right align-top font-medium whitespace-nowrap"
                >
                  {celdaTotal(totales, col.clave)}
                </td>
              ))}
            </tr>
          </tfoot>
        ) : null}
      </table>
    </div>
  );
}
