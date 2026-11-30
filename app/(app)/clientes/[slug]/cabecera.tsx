import { Suspense } from "react";
import { CabeceraTablero, CabeceraTableroCargando } from "@/components/tablero/cabecera-tablero";
import { PRESET_POR_DEFECTO, type SeccionTablero } from "@/lib/contracts";
import { cargarCabecera, cargarPreset, type ParametrosBusqueda } from "./datos";

/**
 * Cabecera del workspace. No vive en el layout porque depende de `?periodo=` y un layout no
 * recibe searchParams: cada página la pinta con su propio Suspense. Lee el tablero con el mismo
 * (slug, preset) que la página, así `cache` lo calcula una sola vez por request.
 * Sin `searchParams` (Conexiones) usa el preset por defecto y oculta el selector.
 */
export function Cabecera({
  params,
  searchParams,
  seccion,
}: {
  params: Promise<{ slug: string }>;
  /** Sección de la página: la cabecera falla con 404 igual que ella. */
  seccion: SeccionTablero | "conexiones";
  searchParams?: ParametrosBusqueda;
}) {
  return (
    <Suspense fallback={<CabeceraTableroCargando />}>
      <ContenidoCabecera params={params} searchParams={searchParams} seccion={seccion} />
    </Suspense>
  );
}

async function ContenidoCabecera({
  params,
  searchParams,
  seccion,
}: {
  params: Promise<{ slug: string }>;
  seccion: SeccionTablero | "conexiones";
  searchParams?: ParametrosBusqueda;
}) {
  const preset = searchParams ? await cargarPreset(searchParams) : PRESET_POR_DEFECTO;
  const { tablero, secciones, esAgencia } = await cargarCabecera(params, preset, seccion);
  return (
    <CabeceraTablero
      tablero={tablero}
      secciones={secciones}
      esAgencia={esAgencia}
      preset={preset}
      mostrarPeriodo={searchParams !== undefined}
    />
  );
}
