import { type NextRequest, NextResponse } from "next/server";
import { SIN_CACHE } from "@/lib/auth/autorizacion";
import { leerSesion } from "@/lib/dal";
import { supabaseServidor } from "@/lib/supabase/server";

/**
 * Cierra una sesión que existe pero ya no está autorizada (p. ej. el email salió de
 * ALLOWED_EMAILS). requireUser() redirige aquí porque un Server Component no puede borrar
 * cookies. Solo actúa sobre sesiones NO autorizadas: un enlace a esta ruta no puede
 * desloguear a un usuario válido (sin CSRF de logout).
 */
export async function GET(request: NextRequest) {
  const { origin } = request.nextUrl;
  const sesion = await leerSesion();

  let destino = `${origin}/login`;
  if (sesion.estado === "ok") destino = `${origin}/`;
  if (sesion.estado === "no-autorizado") {
    const supabase = await supabaseServidor();
    await supabase.auth.signOut();
    destino = `${origin}/login?error=no-autorizado`;
  }

  const respuesta = NextResponse.redirect(destino);
  for (const [clave, valor] of Object.entries(SIN_CACHE)) respuesta.headers.set(clave, valor);
  return respuesta;
}
