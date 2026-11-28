import { notFound } from "next/navigation";
import { Suspense } from "react";
import { FormularioGa4 } from "@/components/conexiones/formulario-ga4";
import { TarjetaGa4, TarjetaGa4Cargando } from "@/components/conexiones/tarjeta-ga4";
import { requireUser } from "@/lib/dal";
import { listarPropiedadesGa4 } from "@/lib/sources/acciones-ga4";
import { obtenerConexionGa4PorSlug } from "@/lib/sources/ga4-conexion";

export const metadata = { title: "Conexiones · MetricFlow" };

export default function PaginaConexiones({ params }: PageProps<"/clientes/[slug]/conexiones">) {
  return (
    <section aria-labelledby="titulo-conexiones" className="flex flex-col gap-4">
      <div>
        <h2 id="titulo-conexiones" className="text-xl font-semibold tracking-tight">
          Conexiones
        </h2>
        <p className="text-sm text-muted-foreground">
          Fuentes de datos de este cliente. Elige la propiedad y sincroniza cuando haga falta.
        </p>
      </div>
      <Suspense fallback={<TarjetaGa4Cargando />}>
        <Contenido params={params} />
      </Suspense>
    </section>
  );
}

async function Contenido({ params }: { params: Promise<{ slug: string }> }) {
  await requireUser();
  const { slug } = await params;
  const [datos, respuesta] = await Promise.all([
    obtenerConexionGa4PorSlug(slug),
    listarPropiedadesGa4(),
  ]);
  if (!datos) notFound();

  const propiedades = respuesta.ok ? respuesta.propiedades : null;
  const nombrePropiedad =
    propiedades?.find((p) => p.id === datos.conexion?.propiedadId)?.nombre ?? null;

  return (
    <TarjetaGa4 conexion={datos.conexion} nombrePropiedad={nombrePropiedad} ahora={new Date()}>
      <FormularioGa4
        clientId={datos.cliente.id}
        propiedadActual={datos.conexion?.propiedadId ?? null}
        habilitada={datos.conexion?.habilitada ?? false}
        diasGuardados={datos.conexion?.diasGuardados ?? 0}
        propiedades={propiedades}
        errorPropiedades={respuesta.ok ? null : respuesta.mensaje}
      />
    </TarjetaGa4>
  );
}
