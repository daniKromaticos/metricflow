import { Suspense } from "react";
import { CabeceraTablero, CabeceraTableroCargando } from "@/components/tablero/cabecera-tablero";
import { cargarCabecera } from "./datos";

// El nombre del cliente y las pestañas dependen de datos: se leen dentro del Suspense,
// después de requireUser() (vía cargarCabecera). Cada página vuelve a verificar la sesión.
export default function LayoutCliente({ children, params }: LayoutProps<"/clientes/[slug]">) {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-8 sm:px-6">
      <Suspense fallback={<CabeceraTableroCargando />}>
        <Cabecera params={params} />
      </Suspense>
      {children}
    </main>
  );
}

async function Cabecera({ params }: { params: Promise<{ slug: string }> }) {
  const { tablero, secciones, esAgencia } = await cargarCabecera(params);
  return <CabeceraTablero tablero={tablero} secciones={secciones} esAgencia={esAgencia} />;
}
