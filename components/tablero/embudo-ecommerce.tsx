import type { Kpi, TableroCliente } from "@/lib/contracts";
import { formatearPorcentaje, formatearValor } from "./formato";
import { AnclasKpi } from "./anclas";
import { Panel } from "./seccion";

type KpisTrafico = NonNullable<TableroCliente["trafico"]>["kpis"];

const NOTA_SIN_EVENTO = "GA4 no está recibiendo este evento";

/** Claves del Resumen que viven en el embudo (no tienen tarjeta propia). */
const ANCLAS_EMBUDO = [
  "vistasProducto",
  "agregadosCarrito",
  "agregadosFavoritos",
  "iniciosCheckout",
  "compras",
  "tasaConversion",
] as const;

type Paso = { kpi: Kpi; valor: number | null };

const valorDe = (kpi: Kpi): number | null => (kpi.sinDato ? null : kpi.valor);

/**
 * Embudo de ecommerce: vistas de producto, carrito, checkout y compras, con el
 * porcentaje de paso entre etapas (cálculo de presentación sobre los valores que llegan).
 * Un paso en 0 es la señal de que falta configurar el evento en GA4. Los pasos y KPIs ausentes (el servidor los quita) no se pintan.
 */
export function EmbudoEcommerce({ kpis, moneda }: { kpis: KpisTrafico; moneda?: string }) {
  const pasos: Paso[] = [
    kpis.vistasProducto,
    kpis.agregadosCarrito,
    kpis.iniciosCheckout,
    kpis.compras,
  ]
    .filter((k): k is Kpi => k !== undefined)
    .map((kpi) => ({ kpi, valor: valorDe(kpi) }));
  const aparte = [kpis.agregadosFavoritos, kpis.tasaConversion].filter(
    (k): k is Kpi => k !== undefined,
  );
  if (pasos.length === 0 && aparte.length === 0) return null;

  const maximo = Math.max(...pasos.map((p) => p.valor ?? 0), 0);

  return (
    <AnclasKpi claves={ANCLAS_EMBUDO}>
      <Panel
        titulo="Embudo de ecommerce"
        descripcion="De la vista de producto a la compra, según los eventos de Google Analytics"
      >
        <div className="flex flex-col gap-5">
          {pasos.length > 0 ? (
            <ol className="flex flex-col gap-3">
              {pasos.map((paso, i) => {
                const previo = i > 0 ? pasos[i - 1]!.valor : null;
                const pasoPct =
                  paso.valor !== null && previo !== null && previo > 0 ? paso.valor / previo : null;
                return (
                  <li key={paso.kpi.etiqueta} className="flex flex-col gap-1">
                    <div className="flex items-baseline justify-between gap-3 text-sm">
                      <span className="min-w-0 truncate">{paso.kpi.etiqueta}</span>
                      <span className="shrink-0 tabular-nums">
                        {paso.valor === null
                          ? "—"
                          : formatearValor(paso.valor, paso.kpi.formato, moneda)}
                        {pasoPct !== null ? (
                          <span className="ml-1.5 text-xs text-muted-foreground">
                            {formatearPorcentaje(pasoPct)} del paso anterior
                          </span>
                        ) : null}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-muted" aria-hidden="true">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${maximo > 0 && paso.valor ? (paso.valor / maximo) * 100 : 0}%`,
                          backgroundColor: "var(--serie-1)",
                        }}
                      />
                    </div>
                    {paso.valor === 0 ? (
                      <p className="text-xs text-muted-foreground">{NOTA_SIN_EVENTO}</p>
                    ) : null}
                  </li>
                );
              })}
            </ol>
          ) : null}
          {aparte.length > 0 ? (
            <dl className="grid gap-3 border-t pt-4 sm:grid-cols-2">
              {aparte.map((kpi) => (
                <div key={kpi.etiqueta} className="flex flex-col gap-0.5">
                  <dt className="text-sm text-muted-foreground">{kpi.etiqueta}</dt>
                  <dd className="text-lg font-semibold tabular-nums">
                    {kpi.sinDato ? "—" : formatearValor(kpi.valor, kpi.formato, moneda)}
                  </dd>
                  {!kpi.sinDato && kpi.valor === 0 && kpi !== kpis.tasaConversion ? (
                    <p className="text-xs text-muted-foreground">{NOTA_SIN_EVENTO}</p>
                  ) : null}
                </div>
              ))}
            </dl>
          ) : null}
        </div>
      </Panel>
    </AnclasKpi>
  );
}
