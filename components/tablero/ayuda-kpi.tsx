"use client";

import { Info } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/**
 * Icono «ⓘ» con la explicación de un indicador. Usa el Popover de base-ui en vez del Tooltip:
 * se abre al pasar el ratón (`openOnHover`) y con el foco del teclado, y el toque en móvil lo
 * abre porque el trigger sigue siendo un botón que alterna el popover (el Tooltip no abre con
 * toque). Cierra con Escape o tocando fuera.
 */
export function AyudaKpi({
  etiqueta,
  texto,
  nota,
}: {
  etiqueta: string;
  texto: string;
  /** Texto adicional (p. ej. la nota de valor estimado). */
  nota?: string;
}) {
  return (
    <Popover>
      <PopoverTrigger
        openOnHover
        data-tour="ayuda"
        delay={150}
        aria-label={`Qué mide: ${etiqueta}`}
        className="inline-flex size-5 shrink-0 items-center justify-center rounded-full text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <Info className="size-3.5" aria-hidden="true" />
      </PopoverTrigger>
      <PopoverContent align="start" side="top" className="max-w-xs px-3 py-2 text-xs">
        <p>{texto}</p>
        {nota ? <p className="mt-1.5 text-muted-foreground">{nota}</p> : null}
      </PopoverContent>
    </Popover>
  );
}
