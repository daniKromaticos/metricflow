import { cn } from "@/lib/utils";

export type FilaBarra = {
  etiqueta: string;
  valor: number;
  /** Texto ya formateado del valor. */
  texto: string;
  /** Texto secundario opcional (p. ej. proporción). */
  detalle?: string;
  /** Resalta la fila (p. ej. la marca del cliente). */
  destacada?: boolean;
};

/**
 * Barras horizontales como lista accesible: el valor siempre va en texto, la barra es decorativa.
 * El ancho es solo escala visual respecto al máximo de la lista.
 */
export function Barras({
  filas,
  color = "var(--serie-1)",
}: {
  filas: FilaBarra[];
  color?: string;
}) {
  const maximo = Math.max(...filas.map((f) => f.valor), 0);
  return (
    <ul className="flex flex-col gap-3">
      {filas.map((fila) => (
        <li key={fila.etiqueta} className="flex flex-col gap-1">
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span
              className={cn("min-w-0 truncate", fila.destacada && "font-semibold")}
              title={fila.etiqueta}
            >
              {fila.etiqueta}
            </span>
            <span className="shrink-0 tabular-nums">
              {fila.texto}
              {fila.detalle ? (
                <span className="ml-1.5 text-xs text-muted-foreground">{fila.detalle}</span>
              ) : null}
            </span>
          </div>
          <div className="h-2 rounded-full bg-muted" aria-hidden="true">
            <div
              className="h-full rounded-full"
              style={{
                width: `${maximo > 0 ? (fila.valor / maximo) * 100 : 0}%`,
                backgroundColor: color,
              }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
