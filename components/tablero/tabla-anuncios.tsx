"use client";

import { ArrowDown, ArrowUp, ChevronsUpDown, ExternalLink, ImageIcon } from "lucide-react";
import Image from "next/image";
import { useMemo, useState, type ReactNode } from "react";
import type { SeccionAnuncios } from "@/lib/contracts";
import { Skeleton } from "@/components/ui/skeleton";
import { buttonVariants } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { formatearEntero, formatearMoneda, formatearPorcentaje } from "./formato";
import { ESTADOS, Estado } from "./tabla-campanas";
import { Variacion } from "./variacion";

const SIN_VALOR = "—";
const AVISO_ALCANCE =
  "El alcance no se puede sumar por días; solo está disponible en los periodos predefinidos";

/** Fila tal como llega: completa para la agencia, reducida (FilaAnuncioCliente) para el cliente. */
export type FilaTablaAnuncios = SeccionAnuncios["tablaAnuncios"][number];

type Direccion = "asc" | "desc";
type ClaveMetrica =
  | "resultados"
  | "costePorResultado"
  | "gasto"
  | "impresiones"
  | "alcance"
  | "clicsEnlace"
  | "ctr"
  | "compras"
  | "valorCompras"
  | "roas";
type ClaveOrden = "anuncio" | "estado" | ClaveMetrica;

const COLUMNAS: { clave: ClaveMetrica; titulo: string }[] = [
  { clave: "resultados", titulo: "Resultados" },
  { clave: "costePorResultado", titulo: "Coste por resultado" },
  { clave: "gasto", titulo: "Importe gastado" },
  { clave: "impresiones", titulo: "Impresiones" },
  { clave: "alcance", titulo: "Alcance" },
  { clave: "clicsEnlace", titulo: "Clics en el enlace" },
  { clave: "ctr", titulo: "CTR" },
  { clave: "compras", titulo: "Compras" },
  { clave: "valorCompras", titulo: "Valor de compras" },
  { clave: "roas", titulo: "ROAS" },
];

const FIJA_ANUNCIO = "sticky left-0 w-[22rem] min-w-[22rem] max-w-[22rem]";
const SOMBRA_FIJA = "shadow-[inset_-1px_0_0_var(--border)]";

type Variaciones = Partial<Record<ClaveMetrica, number | null>>;

/** Variación de la fila para una columna (la agencia trae más claves que el cliente). */
function variacionDe(f: FilaTablaAnuncios, clave: ClaveMetrica): number | null {
  const v = f.variacion as Variaciones | null | undefined;
  return v?.[clave] ?? null;
}

function valorOrden(f: FilaTablaAnuncios, clave: ClaveOrden): number | string | null {
  switch (clave) {
    case "anuncio":
      return f.anuncio;
    case "estado":
      return f.estado ? ESTADOS[f.estado].texto : null;
    case "resultados":
      return f.resultado ? (f.resultados ?? null) : null;
    default:
      return f[clave] ?? null;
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

function Cifra({
  principal,
  debajo,
  variacion = null,
  mejorSiBaja = false,
}: {
  principal: ReactNode;
  debajo?: ReactNode;
  variacion?: number | null;
  mejorSiBaja?: boolean;
}) {
  return (
    <div className="flex flex-col items-end leading-tight">
      <span className="tabular-nums">{principal}</span>
      {debajo ? (
        <span className="mt-0.5 max-w-[11rem] truncate text-xs font-normal text-muted-foreground">
          {debajo}
        </span>
      ) : null}
      {variacion !== null ? (
        <Variacion
          variacion={variacion}
          mejorSiBaja={mejorSiBaja}
          className="mt-0.5 text-xs [&_svg]:size-3"
        />
      ) : null}
    </div>
  );
}

/** Alcance sin dato (rango personalizado): guion con la explicación accesible. */
function AlcanceNoDisponible() {
  return (
    <span title={AVISO_ALCANCE}>
      <span aria-hidden>{SIN_VALOR}</span>
      <span className="sr-only">{AVISO_ALCANCE}</span>
    </span>
  );
}

/** Miniatura de 48 px. Las URL de Meta caducan: si falla o no hay, un marcador neutro. */
function Miniatura({ url }: { url: string | null }) {
  const [fallo, setFallo] = useState(false);
  if (!url || fallo) {
    return (
      <span
        data-slot="miniatura-marcador"
        aria-hidden
        className="flex size-12 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground"
      >
        <ImageIcon className="size-5" />
      </span>
    );
  }
  return (
    <Image
      src={url}
      alt=""
      width={48}
      height={48}
      unoptimized
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFallo(true)}
      className="size-12 shrink-0 rounded-md bg-muted object-cover"
    />
  );
}

/** Imagen ampliada: solo existe mientras la tarjeta está abierta, así que se descarga entonces. */
function ImagenAmpliada({ url }: { url: string | null }) {
  const [cargada, setCargada] = useState(false);
  const [fallo, setFallo] = useState(false);
  return (
    <div className="relative flex size-[280px] items-center justify-center overflow-hidden rounded-md bg-muted">
      {!url || fallo ? (
        <ImageIcon
          aria-hidden
          data-slot="imagen-marcador"
          className="size-10 text-muted-foreground"
        />
      ) : (
        <>
          {!cargada ? (
            <Skeleton data-slot="imagen-esqueleto" className="absolute inset-0 rounded-none" />
          ) : null}
          <Image
            src={url}
            alt=""
            width={280}
            height={280}
            unoptimized
            loading="eager"
            referrerPolicy="no-referrer"
            onLoad={() => setCargada(true)}
            onError={() => setFallo(true)}
            className="size-full object-contain"
          />
        </>
      )}
    </div>
  );
}

/** Enlaces a la publicación: la vista previa solo si no hay Instagram ni Facebook. */
function EnlacesPublicacion({ enlaces }: { enlaces: FilaTablaAnuncios["enlaces"] }) {
  const lista = [
    enlaces.instagram ? { texto: "Ver en Instagram", href: enlaces.instagram } : null,
    enlaces.facebook ? { texto: "Ver en Facebook", href: enlaces.facebook } : null,
  ].filter((e): e is { texto: string; href: string } => e !== null);
  if (lista.length === 0 && enlaces.vistaPrevia) {
    lista.push({ texto: "Ver vista previa", href: enlaces.vistaPrevia });
  }
  if (lista.length === 0) return null;
  return (
    <div data-slot="enlaces-publicacion" className="flex flex-wrap gap-2 border-t pt-3">
      {lista.map(({ texto, href }) => (
        <a
          key={href}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          {texto}
          <ExternalLink aria-hidden="true" />
          <span className="sr-only">(se abre en otra pestaña)</span>
        </a>
      ))}
    </div>
  );
}

/** Contenido de la tarjeta: solo muestra lo que trae la fila, sin calcular nada. */
function DetalleAnuncio({ f, moneda }: { f: FilaTablaAnuncios; moneda: string }) {
  const contexto = [f.conjunto, f.campana].filter(Boolean).join(" · ");
  const detalles: [string, ReactNode][] = [];
  if (f.estado !== undefined) detalles.push(["Estado", <Estado key="e" estado={f.estado} />]);
  if (f.resultado && f.resultados !== undefined)
    detalles.push([f.resultado.etiqueta, formatearEntero(f.resultados)]);
  if (f.gasto !== undefined) detalles.push(["Importe gastado", formatearMoneda(f.gasto, moneda)]);
  detalles.push(["Impresiones", formatearEntero(f.impresiones)]);
  detalles.push([
    "Alcance",
    f.alcance === null ? <AlcanceNoDisponible key="a" /> : formatearEntero(f.alcance),
  ]);
  detalles.push(["Clics en el enlace", formatearEntero(f.clicsEnlace)]);
  if (f.ctr !== undefined)
    detalles.push(["CTR", f.ctr === null ? SIN_VALOR : formatearPorcentaje(f.ctr)]);
  if (f.compras !== undefined) detalles.push(["Compras", formatearEntero(f.compras)]);
  if (f.roas !== undefined)
    detalles.push([
      "ROAS",
      f.roas === null ? SIN_VALOR : `${f.roas.toFixed(2).replace(".", ",")}x`,
    ]);
  return (
    <div className="flex w-[320px] max-w-full flex-col gap-3 p-4 text-left">
      <ImagenAmpliada url={f.miniaturaGrande ?? f.miniatura} />
      <div className="min-w-0">
        <p className="text-sm font-medium break-words">{f.anuncio}</p>
        {contexto ? <p className="mt-0.5 text-xs text-muted-foreground">{contexto}</p> : null}
      </div>
      <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-xs">
        {detalles.map(([titulo, valor]) => (
          <div key={titulo} className="contents">
            <dt className="text-muted-foreground">{titulo}</dt>
            <dd className="text-right tabular-nums">{valor}</dd>
          </div>
        ))}
      </dl>
      <EnlacesPublicacion enlaces={f.enlaces} />
    </div>
  );
}

/**
 * Celda Anuncio: miniatura y nombre como disparador de una tarjeta flotante con el detalle.
 * Se abre con el cursor (200 ms) o con el foco del teclado, sigue abierta mientras el cursor
 * está sobre ella (se puede pasar del disparador a la tarjeta) y se cierra con Escape. El foco
 * no se roba al abrir: con Tab se llega a los enlaces de dentro.
 */
function TarjetaAnuncio({
  f,
  moneda,
  contexto,
}: {
  f: FilaTablaAnuncios;
  moneda: string;
  contexto: string;
}) {
  const [abierta, setAbierta] = useState(false);
  return (
    <Popover open={abierta} onOpenChange={setAbierta}>
      <PopoverTrigger
        openOnHover
        delay={200}
        closeDelay={200}
        onFocus={() => setAbierta(true)}
        aria-label={`Ver detalle del anuncio ${f.anuncio}`}
        className="flex w-full items-center gap-3 rounded-sm text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <Miniatura key={f.miniatura ?? "sin-miniatura"} url={f.miniatura} />
        <div className="min-w-0">
          <span className="block truncate" title={f.anuncio}>
            {f.anuncio}
          </span>
          {contexto ? (
            <span
              className="mt-0.5 block truncate text-xs font-normal text-muted-foreground"
              title={contexto}
            >
              {contexto}
            </span>
          ) : null}
        </div>
      </PopoverTrigger>
      <PopoverContent side="right" align="start" initialFocus={false} className="p-0">
        <DetalleAnuncio f={f} moneda={moneda} />
      </PopoverContent>
    </Popover>
  );
}

export function TablaAnuncios({
  filas: recibidas,
  moneda,
}: {
  filas: FilaTablaAnuncios[];
  moneda: string;
}) {
  // Orden inicial: el que llega (el servidor ya lo decide), sin clave activa.
  const [orden, setOrden] = useState<{ clave: ClaveOrden; dir: Direccion } | null>(null);

  // Solo se pintan las columnas cuyos campos llegan; la UI no decide por rol.
  const hayEstado = recibidas.some((f) => f.estado !== undefined);
  const columnas = useMemo(
    () => COLUMNAS.filter((c) => recibidas.some((f) => f[c.clave] !== undefined)),
    [recibidas],
  );

  const filas = useMemo(() => {
    if (!orden) return recibidas;
    return [...recibidas].sort((a, b) =>
      comparar(valorOrden(a, orden.clave), valorOrden(b, orden.clave), orden.dir),
    );
  }, [recibidas, orden]);

  const alternar = (clave: ClaveOrden) =>
    setOrden((actual) =>
      actual?.clave === clave
        ? { clave, dir: actual.dir === "asc" ? "desc" : "asc" }
        : { clave, dir: clave === "anuncio" || clave === "estado" ? "asc" : "desc" },
    );

  const dinero = (n: number) => formatearMoneda(n, moneda);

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

  function celda(f: FilaTablaAnuncios, clave: ClaveMetrica): ReactNode {
    const variacion = variacionDe(f, clave);
    const mejorSiBaja = clave === "costePorResultado";
    const conVariacion = (principal: ReactNode, debajo?: ReactNode) => (
      <Cifra
        principal={principal}
        debajo={debajo}
        variacion={variacion}
        mejorSiBaja={mejorSiBaja}
      />
    );
    switch (clave) {
      case "resultados":
        return f.resultado && f.resultados !== undefined
          ? conVariacion(formatearEntero(f.resultados), f.resultado.etiqueta)
          : SIN_VALOR;
      case "costePorResultado":
        return f.resultado && f.costePorResultado != null
          ? conVariacion(dinero(f.costePorResultado), f.resultado.etiquetaCoste)
          : SIN_VALOR;
      case "gasto":
        return f.gasto === undefined ? SIN_VALOR : conVariacion(dinero(f.gasto));
      case "ctr":
        return f.ctr == null ? SIN_VALOR : conVariacion(formatearPorcentaje(f.ctr));
      case "valorCompras":
        return f.valorCompras === undefined ? SIN_VALOR : conVariacion(dinero(f.valorCompras));
      case "roas":
        return f.roas == null ? SIN_VALOR : conVariacion(`${f.roas.toFixed(2).replace(".", ",")}x`);
      case "alcance":
        return f.alcance === null ? (
          <AlcanceNoDisponible />
        ) : (
          conVariacion(formatearEntero(f.alcance))
        );
      default:
        return f[clave] == null ? SIN_VALOR : conVariacion(formatearEntero(f[clave]));
    }
  }

  const hayVariacion = recibidas.some((f) =>
    columnas.some((c) => variacionDe(f, c.clave) !== null),
  );

  return (
    <div className="flex flex-col gap-2">
      {hayVariacion ? (
        <p data-slot="leyenda-variacion" className="text-xs text-muted-foreground">
          Variación vs. periodo anterior
        </p>
      ) : null}
      <div
        data-slot="tabla-anuncios"
        className="relative max-h-[34rem] w-full overflow-auto rounded-md border"
      >
        <table className="w-max min-w-full border-separate border-spacing-0 text-sm">
          <caption className="sr-only">
            Anuncios de Meta Ads del periodo. Pulsa una cabecera para ordenar.
          </caption>
          <thead>
            <tr>
              {cabecera("anuncio", "Anuncio", false, cn(FIJA_ANUNCIO, SOMBRA_FIJA, "z-30"))}
              {hayEstado ? cabecera("estado", "Estado", false, "z-20") : null}
              {columnas.map((c) => cabecera(c.clave, c.titulo, true, "z-20"))}
            </tr>
          </thead>
          <tbody>
            {filas.map((f) => {
              const contexto = [f.conjunto, f.campana].filter(Boolean).join(" · ");
              return (
                <tr key={f.anuncioId} className="group">
                  <th
                    scope="row"
                    className={cn(
                      FIJA_ANUNCIO,
                      SOMBRA_FIJA,
                      "z-10 border-b bg-card px-3 py-2.5 text-left font-medium group-hover:bg-muted",
                    )}
                  >
                    <TarjetaAnuncio f={f} moneda={moneda} contexto={contexto} />
                  </th>
                  {hayEstado ? (
                    <td className="border-b px-3 py-2.5 align-middle whitespace-nowrap group-hover:bg-muted">
                      <Estado estado={f.estado ?? null} />
                    </td>
                  ) : null}
                  {columnas.map((col) => (
                    <td
                      key={col.clave}
                      className="border-b px-3 py-2.5 text-right align-middle whitespace-nowrap group-hover:bg-muted"
                    >
                      {celda(f, col.clave)}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
