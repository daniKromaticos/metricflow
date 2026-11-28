import { requireUser } from "@/lib/dal";
import { type EnlaceNav, EnlacesNav } from "./enlaces-nav";

/**
 * Enlaces según el rol (la UI solo oculta; cada página vuelve a comprobar el permiso).
 * El rol cliente no tiene navegación: solo ve su tablero. Lee la sesión: usar dentro de <Suspense>.
 */
export async function MenuPrincipal() {
  const usuario = await requireUser();
  if (usuario.rol === "cliente") return null;
  const enlaces: EnlaceNav[] = [{ href: "/", texto: "Clientes" }];
  if (usuario.rol === "admin") enlaces.push({ href: "/admin/usuarios", texto: "Usuarios" });
  return <EnlacesNav enlaces={enlaces} />;
}
