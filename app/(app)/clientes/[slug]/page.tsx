import { Suspense } from "react";
import { SeccionResumen } from "@/components/tablero/seccion-resumen";
import { SeccionCargando } from "@/components/tablero/seccion";
import { cargarTablero } from "./datos";

export const metadata = { title: "Resumen · MetricFlow" };

export default function PaginaResumen({ params }: PageProps<"/clientes/[slug]">) {
  return (
    <Suspense fallback={<SeccionCargando />}>
      <Contenido params={params} />
    </Suspense>
  );
}

async function Contenido({ params }: { params: Promise<{ slug: string }> }) {
  return <SeccionResumen tablero={await cargarTablero(params)} />;
}
