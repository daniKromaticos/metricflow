"use client";

import { useActionState } from "react";
import { Aviso } from "@/components/auth/aviso";
import { Campo } from "@/components/auth/campo";
import { Button } from "@/components/ui/button";
import { cambiarContrasena } from "@/lib/auth/acciones";
import { estadoInicial, LONGITUD_MINIMA_CONTRASENA } from "@/lib/auth/formularios";

export function FormularioNuevaContrasena() {
  const [estado, accion, pendiente] = useActionState(cambiarContrasena, estadoInicial);

  return (
    <form action={accion} className="flex flex-col gap-4" noValidate>
      {estado.error ? <Aviso tipo="error">{estado.error}</Aviso> : null}
      <Campo
        nombre="password"
        etiqueta="Contraseña nueva"
        type="password"
        autoComplete="new-password"
        ayuda={`Mínimo ${LONGITUD_MINIMA_CONTRASENA} caracteres.`}
        error={estado.campos?.password}
        required
      />
      <Campo
        nombre="confirmacion"
        etiqueta="Repite la contraseña"
        type="password"
        autoComplete="new-password"
        error={estado.campos?.confirmacion}
        required
      />
      <Button type="submit" size="lg" disabled={pendiente} aria-busy={pendiente}>
        {pendiente ? "Guardando…" : "Guardar contraseña"}
      </Button>
    </form>
  );
}
