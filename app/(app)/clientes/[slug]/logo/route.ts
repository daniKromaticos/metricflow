import { db } from "@/db";
import { buscarClienteActivoPorSlug, leerLogo } from "@/lib/clientes/logo";
import { requireUser, tieneAccesoCliente } from "@/lib/dal";

/**
 * Logo del cliente. Sin sesión → /login (requireUser). Cliente inexistente, archivado, sin
 * logo o sin acceso del usuario: la MISMA respuesta 404, para no revelar qué clientes existen.
 * Los bytes son PNG/JPEG/WebP verificados al subir; aun así se sirven inertes (nosniff + CSP
 * sandbox) y nunca como documento.
 */
const noEncontrado = () =>
  new Response("No encontrado", {
    status: 404,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, no-store" },
  });

export async function GET(
  request: Request,
  { params }: RouteContext<"/clientes/[slug]/logo">,
): Promise<Response> {
  // Fuera de cualquier try: redirect() lanza una excepción que Next debe ver.
  await requireUser();
  const { slug } = await params;
  const baseDeDatos = db();

  const cliente = await buscarClienteActivoPorSlug(slug, baseDeDatos);
  if (!cliente || !(await tieneAccesoCliente(cliente.id))) return noEncontrado();
  const logo = await leerLogo({ clientId: cliente.id, baseDeDatos });
  if (!logo) return noEncontrado();

  // Caché solo del navegador y de corta vida: la autorización no se delega en ella. El ETag
  // (updated_at) permite revalidar con 304, y eso solo ocurre aquí, DESPUÉS de comprobar
  // sesión y acceso. `?v=` solo cambia la URL al reemplazar el logo; no decide la caché.
  const etag = `"${logo.updatedAt.toISOString()}"`;
  const comunes = {
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "private, max-age=3600",
    ETag: etag,
    Vary: "Cookie",
  };
  const candidatos = (request.headers.get("if-none-match") ?? "")
    .split(",")
    .map((e) => e.trim().replace(/^W\//, ""));
  if (candidatos.includes(etag)) return new Response(null, { status: 304, headers: comunes });

  return new Response(logo.data.slice().buffer as ArrayBuffer, {
    headers: {
      ...comunes,
      "Content-Type": logo.mime,
      "Content-Length": String(logo.data.byteLength),
      "Content-Disposition": "inline",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
