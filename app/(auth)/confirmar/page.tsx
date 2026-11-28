import { Suspense } from "react";
import { Aviso } from "@/components/auth/aviso";
import { EnlaceRecuperar, FormularioConfirmar } from "@/components/auth/formulario-confirmar";
import { FormularioCargando, TarjetaAuth } from "@/components/auth/tarjeta-auth";
import { esquemaEnlace } from "@/lib/auth/formularios";

/**
 * Destino de los enlaces de los correos de Supabase:
 * {{ .SiteURL }}/confirmar?token_hash={{ .TokenHash }}&type=invite|recovery&next=/nueva-contrasena
 * Visitarla (GET) NO consume el token: solo muestra el botón que lo canjea por POST.
 */
export default function PaginaConfirmar({ searchParams }: PageProps<"/confirmar">) {
  return (
    <TarjetaAuth titulo="Confirma tu acceso" descripcion="Confirma para continuar">
      <Suspense fallback={<FormularioCargando />}>
        <ContenidoConfirmar searchParams={searchParams} />
      </Suspense>
    </TarjetaAuth>
  );
}

const primero = (valor: string | string[] | undefined) => (Array.isArray(valor) ? valor[0] : valor);

async function ContenidoConfirmar({
  searchParams,
}: {
  searchParams: PageProps<"/confirmar">["searchParams"];
}) {
  const params = await searchParams;
  const enlace = esquemaEnlace.safeParse({
    token_hash: primero(params.token_hash),
    type: primero(params.type),
    next: primero(params.next),
  });

  if (!enlace.success) {
    return (
      <div className="flex flex-col gap-4">
        <Aviso tipo="error">El enlace no es válido o ya caducó. Pide uno nuevo.</Aviso>
        <EnlaceRecuperar />
      </div>
    );
  }

  const { token_hash, type, next } = enlace.data;
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        {type === "invite"
          ? "Te invitaron a MetricFlow. Pulsa continuar para crear tu contraseña."
          : "Pulsa continuar para crear una contraseña nueva."}
      </p>
      <FormularioConfirmar tokenHash={token_hash} tipo={type} siguiente={next ?? ""} />
    </div>
  );
}
