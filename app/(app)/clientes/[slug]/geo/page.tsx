import { Suspense } from "react";
import { Aparicion } from "@/components/tablero/aparicion";
import { SeccionCargando } from "@/components/tablero/seccion";
import { SeccionGeo } from "@/components/tablero/seccion-geo";
import { cargarSeccion } from "../datos";

export const metadata = { title: "GEO · MetricFlow" };

export default function PaginaGeo({ params }: PageProps<"/clientes/[slug]/geo">) {
  return (
    <Suspense fallback={<SeccionCargando />}>
      <Contenido params={params} />
    </Suspense>
  );
}

async function Contenido({ params }: { params: Promise<{ slug: string }> }) {
  const { tablero, puedeConectar } = await cargarSeccion(params, "geo");
  return (
    <Aparicion>
      <SeccionGeo tablero={tablero} puedeConectar={puedeConectar} />
    </Aparicion>
  );
}
