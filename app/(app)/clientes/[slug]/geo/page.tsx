import { Suspense } from "react";
import { SeccionCargando } from "@/components/tablero/seccion";
import { SeccionGeo } from "@/components/tablero/seccion-geo";
import { cargarTablero } from "../datos";

export const metadata = { title: "GEO · MetricFlow" };

export default function PaginaGeo({ params }: PageProps<"/clientes/[slug]/geo">) {
  return (
    <Suspense fallback={<SeccionCargando />}>
      <Contenido params={params} />
    </Suspense>
  );
}

async function Contenido({ params }: { params: Promise<{ slug: string }> }) {
  return <SeccionGeo tablero={await cargarTablero(params)} />;
}
