import { Suspense } from "react";
import { TransicionSeccion } from "@/components/tablero/transicion-seccion";
import { Aparicion } from "@/components/tablero/aparicion";
import { SeccionCargando } from "@/components/tablero/seccion";
import { SeccionAnuncios } from "@/components/tablero/seccion-anuncios";
import { cargarSeleccion, cargarSeccion, type ParametrosBusqueda } from "../datos";

export const metadata = { title: "Anuncios · MetricFlow" };

export default function PaginaAnuncios({
  params,
  searchParams,
}: PageProps<"/clientes/[slug]/anuncios">) {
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
    "anuncios",
    await cargarSeleccion(searchParams),
  );
  return (
    <Aparicion>
      <SeccionAnuncios tablero={tablero} puedeConectar={puedeConectar} />
    </Aparicion>
  );
}
