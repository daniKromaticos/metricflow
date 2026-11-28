import { requireUser } from "@/lib/dal";
import { MenuUsuario } from "@/components/auth/menu-usuario";

/** Menú de la cuenta del usuario. Lee la sesión: usar siempre dentro de <Suspense>. */
export async function UsuarioActual() {
  const usuario = await requireUser();
  return <MenuUsuario email={usuario.email} rol={usuario.rol} />;
}

export function UsuarioActualCargando() {
  return (
    <div className="flex h-9 items-center gap-1.5 px-1.5" aria-hidden="true">
      <div className="size-7 animate-pulse rounded-full bg-muted" />
      <div className="size-4 animate-pulse rounded bg-muted" />
    </div>
  );
}
