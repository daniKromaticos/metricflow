import { CircleDashed, FlaskConical } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { formatearFechaHora } from "./formato";

/** Distintivo visible en la cabecera cuando el tablero sale de la fuente demo. */
export function DistintivoDemo() {
  return (
    <Badge
      variant="outline"
      className="h-6 gap-1.5 border-amber-600/50 px-2 text-amber-800 dark:text-amber-300"
    >
      <FlaskConical aria-hidden="true" />
      Datos de ejemplo
    </Badge>
  );
}

/** "Actualizado el …" de una fuente, o "Sin conectar" si nunca se sincronizó. */
export function EstadoFuente({
  nombre,
  actualizacion,
}: {
  nombre: string;
  actualizacion: string | null;
}) {
  if (!actualizacion) {
    return (
      <Badge variant="secondary" className="gap-1">
        <CircleDashed aria-hidden="true" />
        {nombre}: sin conectar
      </Badge>
    );
  }
  return (
    <span className="text-xs text-muted-foreground">
      {nombre}: actualizado el{" "}
      <time dateTime={actualizacion} className="tabular-nums">
        {formatearFechaHora(actualizacion)}
      </time>
    </span>
  );
}
