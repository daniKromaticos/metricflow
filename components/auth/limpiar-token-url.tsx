"use client";

import { useEffect, useState } from "react";
import { Aviso } from "@/components/auth/aviso";

/**
 * Si se llega con un enlace de correo en formato antiguo (flujo implícito: tokens en el
 * fragmento `#access_token=…`), borra el token de la URL y del historial para que no quede
 * expuesto (capturas, copiar/pegar, extensiones) y explica qué hacer. La app NUNCA usa
 * esos tokens: las sesiones solo se crean por /confirmar (POST).
 */
export function LimpiarTokenUrl() {
  const [habiaToken, setHabiaToken] = useState(false);

  useEffect(() => {
    const fragmento = window.location.hash;
    if (!/access_token=|refresh_token=/.test(fragmento)) return;
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
    // Sincroniza con un sistema externo (la URL del navegador): solo se sabe en el cliente.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setHabiaToken(true);
  }, []);

  if (!habiaToken) return null;
  return (
    <Aviso tipo="error">
      Ese enlace usa un formato que ya no se admite. Pide uno nuevo en «¿Olvidaste tu contraseña?»
      (o una invitación nueva al equipo).
    </Aviso>
  );
}
