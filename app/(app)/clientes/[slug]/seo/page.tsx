import { Suspense } from "react";
import { Aparicion } from "@/components/tablero/aparicion";
import { SeccionCargando } from "@/components/tablero/seccion";
import { SeccionSeo } from "@/components/tablero/seccion-seo";
import { cargarSeccion } from "../datos";

export const metadata = { title: "Posicionamiento en Google · MetricFlow" };

export default function PaginaSeo({ params }: PageProps<"/clientes/[slug]/seo">) {
  return (
    <Suspense fallback={<SeccionCargando />}>
      <Contenido params={params} />
    </Suspense>
  );
}

async function Contenido({ params }: { params: Promise<{ slug: string }> }) {
  const { tablero, puedeConectar } = await cargarSeccion(params, "seo");
  return (
    <Aparicion>
      <SeccionSeo tablero={tablero} puedeConectar={puedeConectar} />
    </Aparicion>
  );
}
