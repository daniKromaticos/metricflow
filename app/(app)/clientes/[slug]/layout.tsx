import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CabeceraTablero, CabeceraTableroCargando } from "@/components/tablero/cabecera-tablero";
import { SECCIONES_TABLERO } from "@/lib/contracts";
import { esAgencia, puedeVerSeccionConectada } from "@/lib/auth/autorizacion";
import { requireUser } from "@/lib/dal";
import { listarClientes, obtenerCabeceraCliente } from "@/lib/tablero";
import { tourPendiente } from "@/lib/tour/tour";

/**
 * La cabecera (cliente, periodo y pestañas) vive aquí para que persista al cambiar de sección:
 * solo se renderiza de nuevo el contenido de la página. No depende del periodo (lo resuelve el
 * cliente desde la URL) y no calcula el tablero. Cada página verifica además la sesión y su
 * sección por sí misma.
 */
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
  const usuario = await requireUser();
  const { slug } = await params;
  const agencia = esAgencia(usuario);
  // Solo un cliente necesita saber si tiene varios workspaces (listarClientes ya lo recorta).
  const [cabecera, pendiente, misClientes] = await Promise.all([
    obtenerCabeceraCliente(slug),
    tourPendiente(),
    agencia ? Promise.resolve([]) : listarClientes(),
  ]);
  if (!cabecera) notFound();
  return (
    <CabeceraTablero
      cliente={cabecera.cliente}
      esDemo={cabecera.esDemo}
      momento={cabecera.momento}
      secciones={SECCIONES_TABLERO.filter((s) =>
        puedeVerSeccionConectada(
          usuario,
          s,
          s === "trafico" || s === "anuncios" ? cabecera.conectadas[s] : true,
        ),
      )}
      esAgencia={agencia}
      esCliente={!agencia}
      variosClientes={misClientes.length > 1}
      tourPendiente={pendiente}
    />
  );
}
