import { Suspense } from "react";
import { SeccionCargando } from "@/components/tablero/seccion";
import { SeccionTrafico } from "@/components/tablero/seccion-trafico";
import { cargarTablero } from "../datos";

export const metadata = { title: "Tráfico web · MetricFlow" };

export default function PaginaTrafico({ params }: PageProps<"/clientes/[slug]/trafico">) {
  return (
    <Suspense fallback={<SeccionCargando />}>
      <Contenido params={params} />
    </Suspense>
  );
}

async function Contenido({ params }: { params: Promise<{ slug: string }> }) {
  return <SeccionTrafico tablero={await cargarTablero(params)} />;
}
