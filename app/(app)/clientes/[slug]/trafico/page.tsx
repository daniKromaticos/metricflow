import { Suspense } from "react";
import { Aparicion } from "@/components/tablero/aparicion";
import { SeccionCargando } from "@/components/tablero/seccion";
import { SeccionTrafico } from "@/components/tablero/seccion-trafico";
import { Cabecera } from "../cabecera";
import { cargarPreset, cargarSeccion, type ParametrosBusqueda } from "../datos";

export const metadata = { title: "Tráfico web · MetricFlow" };

export default function PaginaTrafico({
  params,
  searchParams,
}: PageProps<"/clientes/[slug]/trafico">) {
  return (
    <>
      <Cabecera params={params} searchParams={searchParams} seccion={"trafico"} />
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
  const { tablero, puedeConectar, preset } = await cargarSeccion(
    params,
    "trafico",
    await cargarPreset(searchParams),
  );
  return (
    <Aparicion>
      <SeccionTrafico tablero={tablero} puedeConectar={puedeConectar} preset={preset} />
    </Aparicion>
  );
}
