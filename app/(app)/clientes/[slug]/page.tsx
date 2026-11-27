import { Suspense } from "react";
import { Aparicion } from "@/components/tablero/aparicion";
import { SeccionResumen } from "@/components/tablero/seccion-resumen";
import { SeccionCargando } from "@/components/tablero/seccion";
import { cargarSeccion } from "./datos";

export const metadata = { title: "Resumen · MetricFlow" };

export default function PaginaResumen({ params }: PageProps<"/clientes/[slug]">) {
  return (
    <Suspense fallback={<SeccionCargando />}>
      <Contenido params={params} />
    </Suspense>
  );
}

async function Contenido({ params }: { params: Promise<{ slug: string }> }) {
  const { tablero, puedeConectar } = await cargarSeccion(params, "resumen");
  return (
    <Aparicion>
      <SeccionResumen tablero={tablero} puedeConectar={puedeConectar} />
    </Aparicion>
  );
}
