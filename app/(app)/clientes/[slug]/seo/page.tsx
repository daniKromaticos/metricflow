import { Suspense } from "react";
import { Aparicion } from "@/components/tablero/aparicion";
import { SeccionCargando } from "@/components/tablero/seccion";
import { SeccionSeo } from "@/components/tablero/seccion-seo";
import { Cabecera } from "../cabecera";
import { cargarPreset, cargarSeccion, type ParametrosBusqueda } from "../datos";

export const metadata = { title: "Posicionamiento en Google · MetricFlow" };

export default function PaginaSeo({ params, searchParams }: PageProps<"/clientes/[slug]/seo">) {
  return (
    <>
      <Cabecera params={params} searchParams={searchParams} seccion={"seo"} />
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
    "seo",
    await cargarPreset(searchParams),
  );
  return (
    <Aparicion>
      <SeccionSeo tablero={tablero} puedeConectar={puedeConectar} />
    </Aparicion>
  );
}
