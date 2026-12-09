"use client";

import { useEffect, type ReactNode } from "react";

/** Prefijo de las anclas de indicador: el Resumen enlaza a `#kpi-<clave>`. */
export const PREFIJO_ANCLA = "kpi-";

const LIMITE_ESPERA_MS = 3000;
const DURACION_RESALTE_MS = 1500;
const CLASES_RESALTE = ["ring-2", "ring-ring"];

/**
 * Bloque que contiene uno o varios indicadores del Resumen. Cada clave se convierte en un
 * `id="kpi-<clave>"` sobre una capa transparente que cubre el bloque, así varias claves
 * pueden apuntar al mismo sitio y el resalte lo rodea entero.
 */
export function AnclasKpi({
  claves,
  children,
  className,
}: {
  claves: readonly string[];
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={className ? `relative ${className}` : "relative"}>
      {children}
      {claves.map((clave) => (
        <span
          key={clave}
          id={`${PREFIJO_ANCLA}${clave}`}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 scroll-mt-24 rounded-xl"
        />
      ))}
    </div>
  );
}

function idDeHash(hash: string): string | null {
  if (hash.length < 2) return null;
  try {
    return decodeURIComponent(hash.slice(1));
  } catch {
    return null;
  }
}

/**
 * Lleva al indicador del `#kpi-...` de la URL. El contenido llega por streaming, así que si
 * el elemento aún no existe se espera con un MutationObserver (máx. ~3 s). No renderiza nada
 * y no hace nada sin hash o con un hash que no es de un indicador.
 */
export function DesplazarAlAncla() {
  useEffect(() => {
    const id = idDeHash(window.location.hash);
    if (!id || !id.startsWith(PREFIJO_ANCLA)) return;

    let terminado = false;
    let observador: MutationObserver | undefined;
    let limite: ReturnType<typeof setTimeout> | undefined;
    let quitarResalte: ReturnType<typeof setTimeout> | undefined;
    let elemento: HTMLElement | null = null;

    const intentar = (): boolean => {
      const el = document.getElementById(id);
      if (!el) return false;
      const reducido = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
      el.scrollIntoView({ behavior: reducido ? "auto" : "smooth", block: "center" });
      el.classList.add(...CLASES_RESALTE);
      elemento = el;
      quitarResalte = setTimeout(() => el.classList.remove(...CLASES_RESALTE), DURACION_RESALTE_MS);
      return true;
    };

    const parar = () => {
      terminado = true;
      observador?.disconnect();
      if (limite) clearTimeout(limite);
    };

    if (intentar()) {
      terminado = true;
    } else {
      observador = new MutationObserver(() => {
        if (!terminado && intentar()) parar();
      });
      observador.observe(document.body, { childList: true, subtree: true });
      limite = setTimeout(parar, LIMITE_ESPERA_MS);
    }

    return () => {
      parar();
      if (quitarResalte) clearTimeout(quitarResalte);
      elemento?.classList.remove(...CLASES_RESALTE);
    };
  }, []);

  return null;
}
