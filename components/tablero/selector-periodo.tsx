"use client";

import { CalendarDays } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useState, useSyncExternalStore, useTransition } from "react";
import type { DateRange } from "react-day-picker";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { LimitesPeriodo, PresetPeriodo, SeleccionPeriodo } from "@/lib/contracts";
import { cn } from "@/lib/utils";
import { formatearRango } from "./formato";
import { conSeleccion, normalizarRango, OPCIONES_PERIODO } from "./periodo";
import {
  aDia,
  diasDeshabilitados,
  elegirDia,
  rangoAIso,
  rangoAplicable,
  textoRango,
} from "./rango-calendario";

const CONSULTA_ANCHA = "(min-width: 640px)";

/** true en pantallas anchas (2 meses); en móvil y en el servidor, 1 mes. */
function useAncho(): boolean {
  return useSyncExternalStore(
    (aviso) => {
      if (typeof window === "undefined" || !window.matchMedia) return () => {};
      const mq = window.matchMedia(CONSULTA_ANCHA);
      mq.addEventListener("change", aviso);
      return () => mq.removeEventListener("change", aviso);
    },
    () =>
      typeof window !== "undefined" && window.matchMedia
        ? window.matchMedia(CONSULTA_ANCHA).matches
        : false,
    () => false,
  );
}

/**
 * Filtro de periodo global del tablero. La selección vive en la URL: `?periodo=` (el por
 * defecto se omite) o `?desde=&hasta=` para un rango personalizado. El disparador muestra el
 * periodo efectivo y abre un popover con los presets (un clic aplica y cierra) y un calendario
 * de rango. Los días fuera de `limites` están deshabilitados; al aplicar, las fechas se ordenan
 * y se recortan igualmente: nunca se navega a una URL inválida.
 *
 * Elegir un solo día: el primer clic fija el inicio y ya habilita «Aplicar» (se aplica como
 * rango de un día, desde = hasta); un segundo clic en el mismo día lo confirma como rango de un
 * día; un clic en otro día completa el rango (en cualquier orden). Con un rango ya completo, un
 * clic empieza uno nuevo.
 */
export function SelectorPeriodo({
  seleccion,
  limites,
  periodo,
}: {
  seleccion: SeleccionPeriodo;
  /** Fechas elegibles (las calcula el servidor). */
  limites?: LimitesPeriodo;
  /** Periodo efectivo del tablero: si difiere del pedido, el servidor lo recortó. */
  periodo?: { desde: string; hasta: string };
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [pendiente, iniciar] = useTransition();
  const ancho = useAncho();
  const [abierto, setAbierto] = useState(false);

  const efectivo = periodo ?? (seleccion.tipo === "personalizado" ? seleccion : undefined);
  const rangoActual: DateRange | undefined = efectivo
    ? { from: aDia(efectivo.desde), to: aDia(efectivo.hasta) }
    : undefined;
  const [rango, setRango] = useState<DateRange | undefined>(rangoActual);

  const meses = ancho ? 2 : 1;
  const mesInicial = efectivo
    ? (() => {
        const f = aDia(efectivo.hasta);
        return new Date(f.getFullYear(), f.getMonth() - (meses - 1), 1);
      })()
    : undefined;

  const etiquetaPreset =
    seleccion.tipo === "preset"
      ? OPCIONES_PERIODO.find((o) => o.preset === seleccion.preset)?.etiqueta
      : undefined;
  const textoEfectivo = efectivo ? formatearRango(efectivo.desde, efectivo.hasta) : undefined;
  const textoDisparador =
    [etiquetaPreset, textoEfectivo].filter(Boolean).join(" · ") || "Elegir periodo";

  function navegar(destino: SeleccionPeriodo) {
    setAbierto(false);
    iniciar(() => router.push(conSeleccion(pathname, destino)));
  }

  function aplicarPreset(preset: PresetPeriodo) {
    navegar({ tipo: "preset", preset });
  }

  function aplicarRango() {
    const r = rangoAIso(rango, limites);
    if (r) navegar({ tipo: "personalizado", ...r });
  }

  let ajustado = false;
  if (seleccion.tipo === "personalizado" && periodo) {
    const pedido = normalizarRango(seleccion.desde, seleccion.hasta);
    ajustado = pedido.desde !== periodo.desde || pedido.hasta !== periodo.hasta;
  }

  return (
    <div className="flex flex-col items-end gap-1.5">
      <Popover
        open={abierto}
        onOpenChange={(a) => {
          // Al abrir, el calendario parte del periodo vigente.
          if (a) setRango(rangoActual);
          setAbierto(a);
        }}
      >
        <PopoverTrigger
          render={<Button variant="outline" />}
          disabled={pendiente}
          aria-busy={pendiente}
          aria-label={`Periodo: ${textoDisparador}`}
        >
          <CalendarDays aria-hidden="true" />
          <span className="tabular-nums">{textoDisparador}</span>
        </PopoverTrigger>
        <PopoverContent align="end" aria-label="Elegir periodo">
          <div className="flex max-h-[85vh] flex-col overflow-y-auto sm:flex-row">
            <ul
              aria-label="Periodos predefinidos"
              className="flex shrink-0 flex-row flex-wrap gap-1 border-b p-2 sm:w-44 sm:flex-col sm:flex-nowrap sm:border-r sm:border-b-0"
            >
              {OPCIONES_PERIODO.map((o) => {
                const activo = seleccion.tipo === "preset" && seleccion.preset === o.preset;
                return (
                  <li key={o.preset}>
                    <button
                      type="button"
                      aria-current={activo ? "true" : undefined}
                      onClick={() => aplicarPreset(o.preset)}
                      className={cn(
                        "w-full rounded-lg px-2.5 py-1.5 text-left text-sm whitespace-nowrap outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50",
                        activo && "bg-muted font-medium",
                      )}
                    >
                      {o.etiqueta}
                    </button>
                  </li>
                );
              })}
            </ul>
            <div className="flex flex-col">
              <Calendar
                mode="range"
                numberOfMonths={meses}
                defaultMonth={mesInicial}
                startMonth={limites ? aDia(limites.minimo) : undefined}
                endMonth={limites ? aDia(limites.maximo) : undefined}
                disabled={diasDeshabilitados(limites)}
                selected={rango}
                onDayClick={(dia) => setRango((actual) => elegirDia(actual, dia))}
              />
              <div className="flex flex-wrap items-center justify-between gap-2 border-t p-3">
                <p className="text-sm text-muted-foreground tabular-nums" aria-live="polite">
                  {textoRango(rango)}
                </p>
                <div className="flex items-center gap-2">
                  <Button variant="outline" onClick={() => setAbierto(false)}>
                    Cancelar
                  </Button>
                  <Button disabled={!rangoAplicable(rango)} onClick={aplicarRango}>
                    Aplicar
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </PopoverContent>
      </Popover>
      {ajustado ? (
        <p role="status" className="text-xs text-muted-foreground">
          Ajustado al rango con datos disponibles
        </p>
      ) : null}
    </div>
  );
}
