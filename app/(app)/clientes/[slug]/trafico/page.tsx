import { Suspense } from "react";
import { TransicionSeccion } from "@/components/tablero/transicion-seccion";
import { Aparicion } from "@/components/tablero/aparicion";
import { SeccionCargando } from "@/components/tablero/seccion";
import { SeccionTrafico } from "@/components/tablero/seccion-trafico";
import { cargarSeleccion, cargarSeccion, type ParametrosBusqueda } from "../datos";

export const metadata = { title: "Tráfico web · MetricFlow" };

export default function PaginaTrafico({
  params,
  searchParams,
}: PageProps<"/clientes/[slug]/trafico">) {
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
    "trafico",
    await cargarSeleccion(searchParams),
  );
  return (
    <Aparicion>
      <SeccionTrafico tablero={tablero} puedeConectar={puedeConectar} />
    </Aparicion>
  );
}
