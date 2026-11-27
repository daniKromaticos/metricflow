"use server";

import { redirect } from "next/navigation";
import { after } from "next/server";
import { rutaSegura } from "@/lib/auth/autorizacion";
import {
  type EstadoFormulario,
  erroresPorCampo,
  esquemaEnlace,
  esquemaInicioSesion,
  esquemaNuevaContrasena,
  esquemaRecuperacion,
  leerFormulario,
} from "@/lib/auth/formularios";
import { emailConPerfilActivo } from "@/lib/auth/perfiles";
import { evaluarClaims, requireUser, sesionDeEnlaceReciente } from "@/lib/dal";
import { env } from "@/lib/env";
import { supabaseServidor } from "@/lib/supabase/server";

// Excepción documentada a "toda Server Action llama requireUser()": iniciarSesion,
// solicitarRecuperacion, confirmarEnlace y cerrarSesion son anteriores o posteriores a
// la sesión y no tocan datos. cambiarContrasena sí lo llama.

const CREDENCIALES_INCORRECTAS = "Email o contraseña incorrectos.";
const ENLACE_INVALIDO = "El enlace no es válido o ya caducó. Pide uno nuevo.";

/** Email + contraseña. Mismo mensaje para email inexistente, contraseña mala o cuenta ajena. */
export async function iniciarSesion(
  _previo: EstadoFormulario,
  formData: FormData,
): Promise<EstadoFormulario> {
  const datos = leerFormulario(formData);
  const destino = rutaSegura(datos.next);
  const validado = esquemaInicioSesion.safeParse(datos);
  if (!validado.success) {
    return { campos: erroresPorCampo(validado.error), email: datos.email?.trim() };
  }

  const supabase = await supabaseServidor();
  const { data, error } = await supabase.auth.signInWithPassword(validado.data);
  if (error || !data.session) {
    return { error: CREDENCIALES_INCORRECTAS, email: validado.data.email };
  }

  const { data: claims, error: errorClaims } = await supabase.auth.getClaims();
  const sesion = await evaluarClaims(errorClaims ? null : claims?.claims);
  if (sesion.estado !== "ok") {
    // Cuenta válida en Supabase pero sin perfil activo: no dejar la sesión viva
    // ni revelar que la contraseña era correcta.
    await supabase.auth.signOut({ scope: "local" });
    return { error: CREDENCIALES_INCORRECTAS, email: validado.data.email };
  }

  redirect(destino);
}

/**
 * Envía el correo de recuperación. Siempre responde lo mismo y en el mismo tiempo: el envío
 * va en after() (después de responder), así la latencia no revela quién está en la allowlist.
 * El enlace lo arma la plantilla de Supabase ({{ .SiteURL }}/confirmar?...), no esta acción.
 */
export async function solicitarRecuperacion(
  _previo: EstadoFormulario,
  formData: FormData,
): Promise<EstadoFormulario> {
  const datos = leerFormulario(formData);
  const validado = esquemaRecuperacion.safeParse(datos);
  if (!validado.success) {
    return { campos: erroresPorCampo(validado.error), email: datos.email?.trim() };
  }

  const { email } = validado.data;
  // El cliente se crea aquí: cookies() no está disponible una vez enviada la respuesta.
  const supabase = await supabaseServidor();
  // La consulta del perfil también va en after(): su latencia no debe revelar quién tiene
  // cuenta.
  after(async () => {
    const conAcceso = env().ALLOWED_EMAILS.includes(email) || (await emailConPerfilActivo(email));
    if (!conAcceso) return;
    const { error } = await supabase.auth.resetPasswordForEmail(email);
    // Sin el email en el log: basta saber que falló (SMTP caído, límite de envíos…).
    if (error) console.error("[auth] no se pudo enviar el correo de recuperación:", error.code);
  });

  return {
    mensaje:
      "Si el email tiene una cuenta en MetricFlow, te llegará un correo con un enlace para crear una contraseña nueva.",
  };
}

/**
 * Canjea el enlace del correo (invitación o recuperación) por una sesión. Es un POST
 * (botón "Continuar" en /confirmar), no un GET: los escáneres de correo (Safe Links…)
 * visitan los enlaces y gastarían el token de un solo uso. Además, al ser una Server
 * Action, Next valida el Origin: nadie puede loguear a otro con su propio token.
 */
export async function confirmarEnlace(
  _previo: EstadoFormulario,
  formData: FormData,
): Promise<EstadoFormulario> {
  const validado = esquemaEnlace.safeParse(leerFormulario(formData));
  if (!validado.success) return { error: ENLACE_INVALIDO };

  const { token_hash, type, next } = validado.data;
  const supabase = await supabaseServidor();
  const { error } = await supabase.auth.verifyOtp({ type, token_hash });
  if (error) return { error: ENLACE_INVALIDO };

  const { data, error: errorClaims } = await supabase.auth.getClaims();
  if ((await evaluarClaims(errorClaims ? null : data?.claims)).estado !== "ok") {
    await supabase.auth.signOut({ scope: "local" });
    redirect("/login?error=no-autorizado");
  }

  redirect(rutaSegura(next, "/nueva-contrasena"));
}

/**
 * Fija la contraseña. Requiere sesión Y que venga de un enlace de correo reciente
 * (reautenticación): una cookie robada no basta para quedarse con la cuenta.
 * Al terminar cierra las demás sesiones del usuario.
 */
export async function cambiarContrasena(
  _previo: EstadoFormulario,
  formData: FormData,
): Promise<EstadoFormulario> {
  await requireUser();
  if (!(await sesionDeEnlaceReciente())) {
    return {
      error:
        "Por seguridad, la contraseña solo se puede cambiar desde un enlace de correo reciente. Pide uno en «¿Olvidaste tu contraseña?».",
    };
  }

  const validado = esquemaNuevaContrasena.safeParse(leerFormulario(formData));
  if (!validado.success) return { campos: erroresPorCampo(validado.error) };

  const supabase = await supabaseServidor();
  const { error } = await supabase.auth.updateUser({ password: validado.data.password });
  if (error) {
    const mensajes: Record<string, string> = {
      same_password: "La contraseña nueva debe ser distinta de la anterior.",
      weak_password: "La contraseña es demasiado débil. Prueba con una más larga.",
      reauthentication_needed:
        "Por seguridad, pide un enlace nuevo en «¿Olvidaste tu contraseña?» y vuelve a intentarlo.",
    };
    return {
      error:
        (error.code && mensajes[error.code]) ??
        "No se pudo guardar la contraseña. Inténtalo de nuevo.",
    };
  }

  // Si alguien tenía otra sesión abierta (p. ej. robada), deja de valer.
  await supabase.auth.signOut({ scope: "others" });
  redirect("/");
}

/** Cierra la sesión de este dispositivo. */
export async function cerrarSesion() {
  const supabase = await supabaseServidor();
  await supabase.auth.signOut({ scope: "local" });
  redirect("/login");
}
