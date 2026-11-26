import { Suspense } from "react";
import { SeccionCargando } from "@/components/tablero/seccion";
import { SeccionTendencias } from "@/components/tablero/seccion-tendencias";
import { cargarTablero } from "../datos";

export const metadata = { title: "Tendencias · MetricFlow" };

export default function PaginaTendencias({ params }: PageProps<"/clientes/[slug]/tendencias">) {
  return (
    <Suspense fallback={<SeccionCargando />}>
      <Contenido params={params} />
    </Suspense>
  );
}

async function Contenido({ params }: { params: Promise<{ slug: string }> }) {
  return <SeccionTendencias tablero={await cargarTablero(params)} />;
}
