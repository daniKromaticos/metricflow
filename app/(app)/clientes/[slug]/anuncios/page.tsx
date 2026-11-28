import { Suspense } from "react";
import { Aparicion } from "@/components/tablero/aparicion";
import { SeccionCargando } from "@/components/tablero/seccion";
import { SeccionAnuncios } from "@/components/tablero/seccion-anuncios";
import { cargarSeccion } from "../datos";

export const metadata = { title: "Anuncios · MetricFlow" };

export default function PaginaAnuncios({ params }: PageProps<"/clientes/[slug]/anuncios">) {
  return (
    <Suspense fallback={<SeccionCargando />}>
      <Contenido params={params} />
    </Suspense>
  );
}

async function Contenido({ params }: { params: Promise<{ slug: string }> }) {
  const { tablero, puedeConectar } = await cargarSeccion(params, "anuncios");
  return (
    <Aparicion>
      <SeccionAnuncios tablero={tablero} puedeConectar={puedeConectar} />
    </Aparicion>
  );
}
