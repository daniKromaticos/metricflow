import { Suspense } from "react";
import { TransicionSeccion } from "@/components/tablero/transicion-seccion";
import { Aparicion } from "@/components/tablero/aparicion";
import { SeccionCargando } from "@/components/tablero/seccion";
import { SeccionSeo } from "@/components/tablero/seccion-seo";
import { cargarSeleccion, cargarSeccion, type ParametrosBusqueda } from "../datos";

export const metadata = { title: "Posicionamiento en Google · MetricFlow" };

export default function PaginaSeo({ params, searchParams }: PageProps<"/clientes/[slug]/seo">) {
  return (
    <TransicionSeccion>
      <Suspense fallback={<SeccionCargando />}>
        <Contenido params={params} searchParams={searchParams} />
      </Suspense>
    </TransicionSeccion>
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
    await cargarSeleccion(searchParams),
  );
  return (
    <Aparicion>
      <SeccionSeo tablero={tablero} puedeConectar={puedeConectar} />
    </Aparicion>
  );
}
