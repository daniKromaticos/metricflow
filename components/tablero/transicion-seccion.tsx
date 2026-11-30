import { ViewTransition } from "react";

/**
 * Envuelve el contenido de una sección (no la cabecera ni las pestañas) para que, al cambiar de
 * pestaña, deslice en horizontal según el tipo que pone el Link (`nav-forward` / `nav-back`).
 * Sin tipo (recarga, atrás del navegador, Suspense) no anima. Los estilos viven en globals.css,
 * con `prefers-reduced-motion` respetado. Va en cada page.tsx: un layout persiste y no dispara
 * enter/exit.
 */
export function TransicionSeccion({ children }: { children: React.ReactNode }) {
  const mapa = { "nav-forward": "nav-forward", "nav-back": "nav-back", default: "none" } as const;
  return (
    <ViewTransition enter={mapa} exit={mapa} default="none">
      {children}
    </ViewTransition>
  );
}
