import { Suspense } from "react";
import { Aparicion } from "@/components/tablero/aparicion";
import { SeccionCargando } from "@/components/tablero/seccion";
import { SeccionAnuncios } from "@/components/tablero/seccion-anuncios";
import { Cabecera } from "../cabecera";
import { cargarPreset, cargarSeccion, type ParametrosBusqueda } from "../datos";

export const metadata = { title: "Anuncios · MetricFlow" };

export default function PaginaAnuncios({
  params,
  searchParams,
}: PageProps<"/clientes/[slug]/anuncios">) {
  return (
    <>
      <Cabecera params={params} searchParams={searchParams} seccion={"anuncios"} />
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
    "anuncios",
    await cargarPreset(searchParams),
  );
  return (
    <Aparicion>
      <SeccionAnuncios tablero={tablero} puedeConectar={puedeConectar} />
    </Aparicion>
  );
}
