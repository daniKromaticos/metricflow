import { Suspense } from "react";
import { TransicionSeccion } from "@/components/tablero/transicion-seccion";
import { Aparicion } from "@/components/tablero/aparicion";
import { SeccionResumen } from "@/components/tablero/seccion-resumen";
import { ResumenCargando } from "@/components/tablero/seccion";
import { cargarSeleccion, cargarSeccion, type ParametrosBusqueda } from "./datos";

export const metadata = { title: "Resumen · MetricFlow" };

export default function PaginaResumen({ params, searchParams }: PageProps<"/clientes/[slug]">) {
  return (
    <TransicionSeccion>
      <Suspense fallback={<ResumenCargando />}>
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
    "resumen",
    await cargarSeleccion(searchParams),
  );
  return (
    <Aparicion>
      <SeccionResumen tablero={tablero} puedeConectar={puedeConectar} />
    </Aparicion>
  );
}
