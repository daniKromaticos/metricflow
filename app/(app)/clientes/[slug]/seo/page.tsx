import { Suspense } from "react";
import { SeccionCargando } from "@/components/tablero/seccion";
import { SeccionSeo } from "@/components/tablero/seccion-seo";
import { cargarTablero } from "../datos";

export const metadata = { title: "Posicionamiento en Google · MetricFlow" };

export default function PaginaSeo({ params }: PageProps<"/clientes/[slug]/seo">) {
  return (
    <Suspense fallback={<SeccionCargando />}>
      <Contenido params={params} />
    </Suspense>
  );
}

async function Contenido({ params }: { params: Promise<{ slug: string }> }) {
  return <SeccionSeo tablero={await cargarTablero(params)} />;
}
