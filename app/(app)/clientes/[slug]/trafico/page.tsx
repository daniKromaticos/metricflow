import { Suspense } from "react";
import { Aparicion } from "@/components/tablero/aparicion";
import { SeccionCargando } from "@/components/tablero/seccion";
import { SeccionTrafico } from "@/components/tablero/seccion-trafico";
import { cargarSeccion } from "../datos";

export const metadata = { title: "Tráfico web · MetricFlow" };

export default function PaginaTrafico({ params }: PageProps<"/clientes/[slug]/trafico">) {
  return (
    <Suspense fallback={<SeccionCargando />}>
      <Contenido params={params} />
    </Suspense>
  );
}

async function Contenido({ params }: { params: Promise<{ slug: string }> }) {
  const { tablero, puedeConectar } = await cargarSeccion(params, "trafico");
  return (
    <Aparicion>
      <SeccionTrafico tablero={tablero} puedeConectar={puedeConectar} />
    </Aparicion>
  );
}
