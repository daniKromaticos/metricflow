import { Suspense } from "react";
import { Aparicion } from "@/components/tablero/aparicion";
import { SeccionCargando } from "@/components/tablero/seccion";
import { SeccionTendencias } from "@/components/tablero/seccion-tendencias";
import { Cabecera } from "../cabecera";
import { cargarPreset, cargarSeccion, type ParametrosBusqueda } from "../datos";

export const metadata = { title: "Tendencias · MetricFlow" };

export default function PaginaTendencias({
  params,
  searchParams,
}: PageProps<"/clientes/[slug]/tendencias">) {
  return (
    <>
      <Cabecera params={params} searchParams={searchParams} seccion={"tendencias"} />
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
    "tendencias",
    await cargarPreset(searchParams),
  );
  return (
    <Aparicion>
      <SeccionTendencias tablero={tablero} puedeConectar={puedeConectar} />
    </Aparicion>
  );
}
