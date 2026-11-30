import { Suspense } from "react";
import { Aparicion } from "@/components/tablero/aparicion";
import { SeccionResumen } from "@/components/tablero/seccion-resumen";
import { SeccionCargando } from "@/components/tablero/seccion";
import { Cabecera } from "./cabecera";
import { cargarPreset, cargarSeccion, type ParametrosBusqueda } from "./datos";

export const metadata = { title: "Resumen · MetricFlow" };

export default function PaginaResumen({ params, searchParams }: PageProps<"/clientes/[slug]">) {
  return (
    <>
      <Cabecera params={params} searchParams={searchParams} seccion={"resumen"} />
      <Suspense fallback={<SeccionCargando />}>
        <Contenido params={params} searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Contenido({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: ParametrosBusqueda;
}) {
  const { tablero, puedeConectar } = await cargarSeccion(
    params,
    "resumen",
    await cargarPreset(searchParams),
  );
  return (
    <Aparicion>
      <SeccionResumen tablero={tablero} puedeConectar={puedeConectar} />
    </Aparicion>
  );
}
