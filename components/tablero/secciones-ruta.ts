import type { SeccionTablero } from "@/lib/contracts";

/** Pestañas del tablero con ruta propia, en orden de navegación. `reportes` aún no tiene pantalla. */
export const PESTANAS: readonly { seccion: SeccionTablero; ruta: string; nombre: string }[] = [
  { seccion: "resumen", ruta: "", nombre: "Resumen" },
  { seccion: "seo", ruta: "/seo", nombre: "Google" },
  { seccion: "trafico", ruta: "/trafico", nombre: "Tráfico web" },
  { seccion: "tendencias", ruta: "/tendencias", nombre: "Tendencias" },
  { seccion: "geo", ruta: "/geo", nombre: "GEO" },
  { seccion: "anuncios", ruta: "/anuncios", nombre: "Anuncios" },
];

/** Ruta (relativa al workspace) de la primera sección permitida con pantalla, o null. */
export function primeraRutaPermitida(secciones: readonly SeccionTablero[]): string | null {
  const pestana = PESTANAS.find((p) => secciones.includes(p.seccion));
  return pestana ? pestana.ruta : null;
}
