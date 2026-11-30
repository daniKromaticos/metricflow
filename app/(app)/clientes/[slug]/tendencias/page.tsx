import { Suspense } from "react";
import { TransicionSeccion } from "@/components/tablero/transicion-seccion";
import { Aparicion } from "@/components/tablero/aparicion";
import { SeccionCargando } from "@/components/tablero/seccion";
import { SeccionTendencias } from "@/components/tablero/seccion-tendencias";
import { cargarSeleccion, cargarSeccion, type ParametrosBusqueda } from "../datos";

export const metadata = { title: "Tendencias · MetricFlow" };

export default function PaginaTendencias({
  params,
  searchParams,
}: PageProps<"/clientes/[slug]/tendencias">) {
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
    "tendencias",
    await cargarSeleccion(searchParams),
  );
  return (
    <Aparicion>
      <SeccionTendencias tablero={tablero} puedeConectar={puedeConectar} />
    </Aparicion>
  );
}
