import { Suspense } from "react";
import { Aparicion } from "@/components/tablero/aparicion";
import { SeccionCargando } from "@/components/tablero/seccion";
import { SeccionGeo } from "@/components/tablero/seccion-geo";
import { Cabecera } from "../cabecera";
import { cargarPreset, cargarSeccion, type ParametrosBusqueda } from "../datos";

export const metadata = { title: "GEO · MetricFlow" };

export default function PaginaGeo({ params, searchParams }: PageProps<"/clientes/[slug]/geo">) {
  return (
    <>
      <Cabecera params={params} searchParams={searchParams} seccion={"geo"} />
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
    "geo",
    await cargarPreset(searchParams),
  );
  return (
    <Aparicion>
      <SeccionGeo tablero={tablero} puedeConectar={puedeConectar} />
    </Aparicion>
  );
}
