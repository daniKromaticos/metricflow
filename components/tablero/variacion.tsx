import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatearDiferenciaPosicion, formatearVariacion } from "./formato";

type Sentido = "mejora" | "empeora" | "igual";

function sentidoDe(delta: number, mejorSiBaja: boolean): Sentido {
  if (delta === 0) return "igual";
  const sube = delta > 0;
  return sube === !mejorSiBaja ? "mejora" : "empeora";
}

const ESTILOS: Record<Sentido, string> = {
  mejora: "text-emerald-700 dark:text-emerald-400",
  empeora: "text-red-700 dark:text-red-400",
  igual: "text-muted-foreground",
};

const TEXTO_SENTIDO: Record<Sentido, string> = {
  mejora: "mejora",
  empeora: "empeora",
  igual: "sin cambios",
};

/**
 * Variación contra el periodo anterior. No depende solo del color: flecha (dirección),
 * signo y texto oculto para lectores de pantalla ("mejora" / "empeora").
 * `absoluta` se usa para diferencias de posición (ya vienen en posiciones, no en %).
 */
export function Variacion({
  variacion,
  mejorSiBaja = false,
  absoluta = false,
  className,
}: {
  variacion: number | null;
  mejorSiBaja?: boolean;
  absoluta?: boolean;
  className?: string;
}) {
  if (variacion === null) {
    return <span className={cn("text-xs text-muted-foreground", className)}>Sin comparación</span>;
  }
  const sentido = sentidoDe(variacion, mejorSiBaja);
  const Icono = variacion === 0 ? Minus : variacion > 0 ? ArrowUpRight : ArrowDownRight;
  const texto = absoluta ? formatearDiferenciaPosicion(variacion) : formatearVariacion(variacion);
  return (
    <span
      className={cn(
        "inline-flex items-center gap-0.5 text-sm font-medium tabular-nums",
        ESTILOS[sentido],
        className,
      )}
    >
      <Icono className="size-4" aria-hidden="true" />
      {texto}
      <span className="sr-only"> ({TEXTO_SENTIDO[sentido]})</span>
    </span>
  );
}
