import { type NextRequest, NextResponse } from "next/server";
import { esRutaPublica, SIN_CACHE } from "@/lib/auth/autorizacion";
import { actualizarSesion } from "@/lib/supabase/proxy";

/**
 * Chequeo optimista: refresca la sesión y manda a /login a quien no tiene una.
 * NO es la puerta de seguridad: la allowlist y la autorización viven en lib/dal.ts,
 * que toda página, Server Action y ruta llama.
 */
export async function proxy(request: NextRequest) {
  const { respuesta, claims } = await actualizarSesion(request);
  const { pathname, search } = request.nextUrl;

  if (!claims?.sub && !esRutaPublica(pathname)) {
    const login = request.nextUrl.clone();
    login.pathname = "/login";
    login.search = "";
    if (pathname !== "/") login.searchParams.set("next", `${pathname}${search}`);

    const redireccion = NextResponse.redirect(login);
    // Conservar las cookies que haya escrito el refresco de sesión, y nunca cachear.
    for (const cookie of respuesta.cookies.getAll()) redireccion.cookies.set(cookie);
    for (const [clave, valor] of Object.entries(SIN_CACHE)) redireccion.headers.set(clave, valor);
    return redireccion;
  }

  return respuesta;
}

export const config = {
  // Todo menos estáticos e imágenes.
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
