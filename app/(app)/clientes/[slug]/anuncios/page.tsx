import { Suspense } from "react";
import { SeccionCargando } from "@/components/tablero/seccion";
import { SeccionAnuncios } from "@/components/tablero/seccion-anuncios";
import { cargarTablero } from "../datos";

export const metadata = { title: "Anuncios · MetricFlow" };

export default function PaginaAnuncios({ params }: PageProps<"/clientes/[slug]/anuncios">) {
  return (
    <Suspense fallback={<SeccionCargando />}>
      <Contenido params={params} />
    </Suspense>
  );
}

async function Contenido({ params }: { params: Promise<{ slug: string }> }) {
  return <SeccionAnuncios tablero={await cargarTablero(params)} />;
}
