import Link from "next/link";
import { requireUser } from "@/lib/dal";

/** Enlace a la administración, solo para el rol admin. Lee la sesión: usar dentro de <Suspense>. */
export async function EnlaceAdmin() {
  const usuario = await requireUser();
  if (usuario.rol !== "admin") return null;
  return (
    <Link
      href="/admin/usuarios"
      className="text-sm text-muted-foreground transition-colors hover:text-foreground"
    >
      Administración
    </Link>
  );
}
