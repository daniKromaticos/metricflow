"use client";

import { usePathname, useRouter } from "next/navigation";
import { useTransition } from "react";
import type { PresetPeriodo } from "@/lib/contracts";
import { cn } from "@/lib/utils";
import { conPeriodo, leerPreset, OPCIONES_PERIODO } from "./periodo";

/**
 * Filtro de periodo global del tablero. El preset vive en la URL (`?periodo=`); el valor por
 * defecto se omite. Cambiarlo navega a la misma ruta y el servidor recalcula el tablero.
 */
export function SelectorPeriodo({ preset }: { preset: PresetPeriodo }) {
  const router = useRouter();
  const pathname = usePathname();
  const [pendiente, iniciar] = useTransition();

  return (
    <div className="flex items-center gap-2">
      <label htmlFor="selector-periodo" className="text-sm text-muted-foreground">
        Periodo
      </label>
      <select
        id="selector-periodo"
        value={preset}
        disabled={pendiente}
        aria-busy={pendiente}
        onChange={(e) => {
          const destino = conPeriodo(pathname, leerPreset(e.target.value));
          iniciar(() => router.push(destino));
        }}
        className={cn(
          "h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-wait disabled:opacity-60 dark:bg-input/30",
        )}
      >
        {OPCIONES_PERIODO.map((o) => (
          <option key={o.preset} value={o.preset}>
            {o.etiqueta}
          </option>
        ))}
      </select>
    </div>
  );
}
