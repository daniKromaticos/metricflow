import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Cabecera } from "../cabecera";
import { TarjetaLogo, TarjetaLogoCargando } from "@/components/conexiones/tarjeta-logo";
import { FormularioGa4 } from "@/components/conexiones/formulario-ga4";
import { TarjetaGa4, TarjetaGa4Cargando } from "@/components/conexiones/tarjeta-ga4";
import { FormularioMetaAds } from "@/components/conexiones/formulario-meta-ads";
import { TarjetaMetaAds, TarjetaMetaAdsCargando } from "@/components/conexiones/tarjeta-meta-ads";
import { obtenerEstadoLogoPorSlug } from "@/lib/clientes/logo";
import { requireAgencia, SinPermiso } from "@/lib/dal";
import { listarPropiedadesGa4 } from "@/lib/sources/acciones-ga4";
import { listarCuentasMetaAds } from "@/lib/sources/acciones-meta-ads";
import { obtenerConexionGa4PorSlug } from "@/lib/sources/ga4-conexion";
import { obtenerConexionMetaAdsPorSlug } from "@/lib/sources/meta-ads-conexion";

export const metadata = { title: "Conexiones · MetricFlow" };

/** Conexiones es solo de la agencia: a un usuario cliente la ruta le responde 404. */
async function exigirAgencia() {
  try {
    await requireAgencia();
  } catch (error) {
    if (error instanceof SinPermiso) notFound();
    throw error;
  }
}

async function Guardia({ children }: { children: React.ReactNode }) {
  await exigirAgencia();
  return children;
}

export default function PaginaConexiones({ params }: PageProps<"/clientes/[slug]/conexiones">) {
  return (
    <>
      {/* Conexiones no depende del periodo: cabecera sin selector ni rango. */}
      <Cabecera params={params} seccion="conexiones" />
      <Suspense fallback={<TarjetaGa4Cargando />}>
        <Guardia>
          <Contenido params={params} />
        </Guardia>
      </Suspense>
    </>
  );
}

function Contenido({ params }: { params: Promise<{ slug: string }> }) {
  return (
    <section aria-labelledby="titulo-conexiones" className="flex flex-col gap-4">
      <div>
        <h2 id="titulo-conexiones" className="text-xl font-semibold tracking-tight">
          Conexiones
        </h2>
        <p className="text-sm text-muted-foreground">
          Fuentes de datos de este cliente. Elige la propiedad o cuenta y sincroniza cuando haga
          falta.
        </p>
      </div>
      <Suspense fallback={<TarjetaGa4Cargando />}>
        <ContenidoGa4 params={params} />
      </Suspense>
      <Suspense fallback={<TarjetaLogoCargando />}>
        <ContenidoLogo params={params} />
      </Suspense>
      <Suspense fallback={<TarjetaMetaAdsCargando />}>
        <ContenidoMetaAds params={params} />
      </Suspense>
    </section>
  );
}

async function ContenidoGa4({ params }: { params: Promise<{ slug: string }> }) {
  await exigirAgencia();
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

async function ContenidoMetaAds({ params }: { params: Promise<{ slug: string }> }) {
  await exigirAgencia();
  const { slug } = await params;
  // Las dos consultas son independientes: se lanzan a la vez.
  const [datos, respuesta] = await Promise.all([
    obtenerConexionMetaAdsPorSlug(slug),
    listarCuentasMetaAds(),
  ]);
  if (!datos) notFound();

  const cuentas = respuesta.ok ? respuesta.cuentas : null;
  const nombreCuenta = cuentas?.find((c) => c.id === datos.conexion?.cuentaId)?.nombre ?? null;

  return (
    <TarjetaMetaAds conexion={datos.conexion} nombreCuenta={nombreCuenta} ahora={new Date()}>
      <FormularioMetaAds
        clientId={datos.cliente.id}
        cuentaActual={datos.conexion?.cuentaId ?? null}
        habilitada={datos.conexion?.habilitada ?? false}
        diasGuardados={datos.conexion?.diasGuardados ?? 0}
        cuentas={cuentas}
        errorCuentas={respuesta.ok ? null : respuesta.mensaje}
      />
    </TarjetaMetaAds>
  );
}

async function ContenidoLogo({ params }: { params: Promise<{ slug: string }> }) {
  await exigirAgencia();
  const { slug } = await params;
  const estado = await obtenerEstadoLogoPorSlug(slug);
  if (!estado) notFound();
  return (
    <TarjetaLogo
      clientId={estado.clientId}
      slug={slug}
      nombre={estado.nombre}
      logoVersion={estado.logoVersion}
    />
  );
}
