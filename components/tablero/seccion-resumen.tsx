import Link from "next/link";
import { BarChart3, PlugZap } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import type { ClaveGrupoResumen, GrupoResumen, TableroCliente } from "@/lib/contracts";
import { GraficosEvolucion } from "./graficos-evolucion";
import { EncabezadoSeccion, SeccionSinConectar } from "./seccion";
import { RejillaKpis } from "./tarjeta-kpi";

/** Fuente (clave de `actualizacion`) y nombre visible de cada grupo del Resumen. */
const FUENTE_DE_GRUPO: Record<
  ClaveGrupoResumen,
  { nombre: string; clave: "metaAds" | "ga4" | "gsc" }
> = {
  anuncios: { nombre: "Meta Ads", clave: "metaAds" },
  trafico: { nombre: "Google Analytics", clave: "ga4" },
  ecommerce: { nombre: "Google Analytics", clave: "ga4" },
  seo: { nombre: "Search Console", clave: "gsc" },
};

/**
 * Resumen: la vista del cliente. KPIs del periodo elegido agrupados por fuente. La UI solo
 * pinta lo que recibe (el servidor ya recorta lo que el cliente no debe ver): no filtra KPIs ni
 * grupos. Un grupo no conectado (solo le llega a la agencia) se muestra como «Sin conectar».
 * Si llega evolución mensual (solo agencia), se muestran sus gráficos.
 * `resumen` es null si ninguna fuente está conectada.
 */
export function SeccionResumen({
  tablero,
  puedeConectar = true,
}: {
  tablero: TableroCliente;
  puedeConectar?: boolean;
}) {
  const { resumen, periodo, actualizacion } = tablero;
  if (!resumen) {
    return (
      <SeccionSinConectar
        titulo="Resumen"
        fuente="Las fuentes de datos"
        slugCliente={puedeConectar ? tablero.cliente.slug : undefined}
        paraCliente={!puedeConectar}
      />
    );
  }
  const { grupos, evolucion } = resumen;
  // Tráfico y ecommerce comparten fuente (GA4): se muestra una sola vez.
  const fuentes = [
    ...new Map(
      grupos
        .filter((g) => g.conectado)
        .map((g) => [
          FUENTE_DE_GRUPO[g.clave].nombre,
          {
            nombre: FUENTE_DE_GRUPO[g.clave].nombre,
            actualizacion: actualizacion[FUENTE_DE_GRUPO[g.clave].clave] ?? null,
          },
        ]),
    ).values(),
  ];
  const moneda = grupos.find((g) => g.moneda !== null)?.moneda ?? undefined;

  return (
    <section aria-labelledby="titulo-resumen" className="flex flex-col gap-8">
      <EncabezadoSeccion
        id="titulo-resumen"
        titulo="Resumen"
        descripcion="Los indicadores clave del periodo, comparados con el periodo anterior."
        fuentes={fuentes}
      />
      {grupos.length === 0 ? (
        <Card data-tour="resumen-vacio">
          <CardContent className="flex flex-col items-center gap-2 py-12 text-center">
            <BarChart3 className="size-8 text-muted-foreground" aria-hidden="true" />
            <p className="font-medium">Todavía no hay datos para este periodo.</p>
          </CardContent>
        </Card>
      ) : (
        grupos.map((grupo) => (
          <GrupoKpis
            key={grupo.clave}
            grupo={grupo}
            periodo={periodo}
            slugCliente={puedeConectar ? tablero.cliente.slug : undefined}
          />
        ))
      )}
      {evolucion.length > 0 ? (
        <GraficosEvolucion series={evolucion} mesParcial={periodo.mesParcial} moneda={moneda} />
      ) : null}
    </section>
  );
}

function GrupoKpis({
  grupo,
  periodo,
  slugCliente,
}: {
  grupo: GrupoResumen;
  periodo: TableroCliente["periodo"];
  slugCliente?: string;
}) {
  const id = `grupo-resumen-${grupo.clave}`;
  return (
    <section
      aria-labelledby={id}
      data-tour={`grupo-${grupo.clave}`}
      className="flex flex-col gap-3"
    >
      <h3 id={id} className="text-base font-semibold tracking-tight">
        {grupo.titulo}
      </h3>
      {grupo.conectado ? (
        <RejillaKpis
          grupo={grupo.clave}
          periodo={periodo}
          moneda={grupo.moneda ?? undefined}
          kpis={grupo.kpis}
        />
      ) : (
        <Card size="sm">
          <CardContent className="flex items-center gap-3">
            <PlugZap className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <div className="flex flex-col gap-0.5">
              <p className="text-sm font-medium">Sin conectar</p>
              <p className="text-sm text-muted-foreground">
                Esta fuente todavía no está conectada para este cliente.
              </p>
              {slugCliente ? (
                <Link
                  href={`/clientes/${slugCliente}/conexiones`}
                  className="w-fit text-sm font-medium underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  Ir a Conexiones
                </Link>
              ) : null}
            </div>
          </CardContent>
        </Card>
      )}
    </section>
  );
}
