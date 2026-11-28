import { cn } from "@/lib/utils";

/** Colores del símbolo: turquesa, amarillo cálido y coral de la agencia (solo rellenos). */
const COLORES = { turquesa: "#5fa8a9", amarillo: "#ecc25a", coral: "#d57b6e", rojo: "#c8414b" };

/**
 * Símbolo de MetricFlow: tres barras que ascienden (métricas) como una ola (flujo)
 * y un punto de remate en lo alto de la barra mayor (el pico). Es decorativo: el nombre
 * accesible lo pone <Logo>. Con `animado`, el punto sube desde la base de la barra hasta el
 * pico al montarse (app/globals.css, .logo-punto-sube; quieto con "reducir movimiento").
 */
export function SimboloMetricFlow({
  className,
  animado = false,
}: {
  className?: string;
  animado?: boolean;
}) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={cn("size-8 shrink-0", className)}
    >
      <rect x="3" y="15" width="7" height="14" rx="3.5" fill={COLORES.turquesa} />
      <rect x="12.5" y="9" width="7" height="20" rx="3.5" fill={COLORES.amarillo} />
      <rect x="22" y="3" width="7" height="26" rx="3.5" fill={COLORES.coral} />
      <circle
        cx="25.5"
        cy="6.5"
        r="1.9"
        fill={COLORES.rojo}
        className={animado ? "logo-punto-sube" : undefined}
      />
    </svg>
  );
}

type Props = {
  /** `completo`: símbolo + nombre. `simbolo`: solo el símbolo. */
  variante?: "completo" | "simbolo";
  /** Añade «by Kromáticos» bajo el nombre (solo en la variante completa). */
  porKromaticos?: boolean;
  /** Anima el punto rojo subiendo hasta el pico al montarse (p. ej. en el login). */
  animado?: boolean;
  className?: string;
};

/** Logo de marca. El texto usa currentColor, así que sirve en claro y oscuro. */
export function Logo({
  variante = "completo",
  porKromaticos = false,
  animado = false,
  className,
}: Props) {
  const etiqueta =
    variante === "completo" && porKromaticos ? "MetricFlow by Kromáticos" : "MetricFlow";
  if (variante === "simbolo") {
    return (
      <span role="img" aria-label={etiqueta} className={cn("inline-flex", className)}>
        <SimboloMetricFlow animado={animado} />
      </span>
    );
  }
  return (
    <span
      role="img"
      aria-label={etiqueta}
      className={cn("inline-flex items-center gap-2.5", className)}
    >
      <SimboloMetricFlow animado={animado} />
      <span aria-hidden="true" className="flex flex-col leading-none">
        <span className="font-heading text-lg font-semibold tracking-tight">MetricFlow</span>
        {porKromaticos ? (
          <span className="mt-1 text-[0.6875rem] tracking-wide text-muted-foreground">
            by Kromáticos
          </span>
        ) : null}
      </span>
    </span>
  );
}
