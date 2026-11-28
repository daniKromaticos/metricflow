import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Aviso } from "@/components/auth/aviso";
import { FormularioLogin } from "@/components/auth/formulario-login";
import { LimpiarTokenUrl } from "@/components/auth/limpiar-token-url";
import { FormularioCargando, TarjetaAuth } from "@/components/auth/tarjeta-auth";
import { leerSesion } from "@/lib/dal";

// Solo estos códigos producen aviso; cualquier otro valor de la URL se ignora.
const AVISOS: Record<string, string> = {
  "no-autorizado": "Tu cuenta no tiene acceso a MetricFlow. Pide acceso al equipo.",
  enlace: "El enlace no es válido o ya caducó. Pide uno nuevo.",
};

function primero(valor: string | string[] | undefined): string | undefined {
  return Array.isArray(valor) ? valor[0] : valor;
}

export default function PaginaLogin({ searchParams }: PageProps<"/login">) {
  return (
    <TarjetaAuth titulo="Entra a MetricFlow" descripcion="Acceso solo por invitación">
      {/* Fuera del Suspense: borra cuanto antes un token que llegue en el fragmento. */}
      <LimpiarTokenUrl />
      <Suspense fallback={<FormularioCargando />}>
        <ContenidoLogin searchParams={searchParams} />
      </Suspense>
    </TarjetaAuth>
  );
}

async function ContenidoLogin({
  searchParams,
}: {
  searchParams: PageProps<"/login">["searchParams"];
}) {
  const sesion = await leerSesion();
  if (sesion.estado === "ok") redirect("/");

  const params = await searchParams;
  const error = primero(params.error);
  const aviso = error !== undefined && Object.hasOwn(AVISOS, error) ? AVISOS[error] : null;
  const siguiente = primero(params.next) ?? "";

  return (
    <div className="flex flex-col gap-4">
      {aviso ? <Aviso tipo="error">{aviso}</Aviso> : null}
      <FormularioLogin siguiente={siguiente} />
    </div>
  );
}
