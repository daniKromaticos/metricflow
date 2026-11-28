import { cerrarSesion } from "@/lib/auth/acciones";
import { requireUser } from "@/lib/dal";
import { BotonCerrarSesion } from "@/components/auth/boton-cerrar-sesion";

/** Email del usuario y botón de salida. Lee la sesión: usar siempre dentro de <Suspense>. */
export async function UsuarioActual() {
  const usuario = await requireUser();
  return (
    <div className="flex items-center gap-3">
      <span className="max-w-[14rem] truncate text-sm text-muted-foreground" title={usuario.email}>
        {usuario.email}
      </span>
      <form action={cerrarSesion}>
        <BotonCerrarSesion />
      </form>
    </div>
  );
}

export function UsuarioActualCargando() {
  return (
    <div className="flex items-center gap-3" aria-hidden="true">
      <div className="h-4 w-36 animate-pulse rounded bg-muted" />
      <div className="h-7 w-24 animate-pulse rounded-lg bg-muted" />
    </div>
  );
}
