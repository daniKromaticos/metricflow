"use client";

import { useFormStatus } from "react-dom";
import { Button } from "@/components/ui/button";

export function BotonCerrarSesion() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant="outline" size="sm" disabled={pending} aria-busy={pending}>
      {pending ? "Saliendo…" : "Cerrar sesión"}
    </Button>
  );
}
