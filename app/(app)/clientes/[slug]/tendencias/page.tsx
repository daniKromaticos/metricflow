import { Suspense } from "react";
import { Aparicion } from "@/components/tablero/aparicion";
import { SeccionCargando } from "@/components/tablero/seccion";
import { SeccionTendencias } from "@/components/tablero/seccion-tendencias";
import { cargarSeccion } from "../datos";

export const metadata = { title: "Tendencias · MetricFlow" };

export default function PaginaTendencias({ params }: PageProps<"/clientes/[slug]/tendencias">) {
  return (
    <Suspense fallback={<SeccionCargando />}>
      <Contenido params={params} />
    </Suspense>
  );
}

async function Contenido({ params }: { params: Promise<{ slug: string }> }) {
  const { tablero, puedeConectar } = await cargarSeccion(params, "tendencias");
  return (
    <Aparicion>
      <SeccionTendencias tablero={tablero} puedeConectar={puedeConectar} />
    </Aparicion>
  );
}
