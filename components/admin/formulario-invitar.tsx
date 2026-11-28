"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { type FormEvent, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { invitarUsuarioAccion } from "@/lib/admin/acciones";
import type { ClienteAsignable } from "@/lib/admin/tipos";
import { CamposAcceso } from "./campos-acceso";
import { type ValorAcceso, validarAcceso } from "./etiquetas";

const INICIAL: ValorAcceso = { rol: "equipo", clienteId: null, secciones: [] };

/** Invita a un usuario por correo, con su rol y (si es cliente) su cliente y secciones. */
export function FormularioInvitar({
  clientes,
  alInvitar,
  alCancelar,
}: {
  clientes: ClienteAsignable[];
  /** Se llama tras una invitación correcta (p. ej. para cerrar el modal). */
  alInvitar?: () => void;
  /** Si se pasa, muestra un botón «Cancelar». */
  alCancelar?: () => void;
}) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [acceso, setAcceso] = useState<ValorAcceso>(INICIAL);
  // Solo errores de validación del formulario; el resultado del servidor va en un toast.
  const [errorFormulario, setErrorFormulario] = useState<string | null>(null);
  const [enviando, iniciar] = useTransition();

  function enviar(evento: FormEvent) {
    evento.preventDefault();
    const validado = validarAcceso(email, acceso);
    if (!validado.ok) {
      setErrorFormulario(validado.mensaje);
      return;
    }
    setErrorFormulario(null);
    iniciar(async () => {
      const r = await invitarUsuarioAccion(validado.datos);
      if (!r.ok) {
        toast.error(r.mensaje);
        return;
      }
      if (r.vinculada) {
        toast.success("Vinculada a una cuenta existente: no se envió correo", {
          description: `${validado.datos.email} puede entrar con su contraseña o usar «¿Olvidaste tu contraseña?».`,
        });
      } else {
        toast.success("Invitación enviada", { description: validado.datos.email });
      }
      setEmail("");
      setAcceso(INICIAL);
      router.refresh();
      alInvitar?.();
    });
  }

  return (
    <form onSubmit={enviar} noValidate className="flex flex-col gap-5">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="invitar-email">Email</Label>
        <Input
          id="invitar-email"
          type="email"
          autoComplete="off"
          placeholder="nombre@empresa.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          disabled={enviando}
          className="h-9 w-full"
        />
      </div>
      <CamposAcceso
        idBase="invitar"
        valor={acceso}
        onChange={setAcceso}
        clientes={clientes}
        deshabilitado={enviando}
      />
      <div aria-live="polite">
        {errorFormulario ? (
          <p role="alert" className="text-sm text-destructive">
            {errorFormulario}
          </p>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2">
        {alCancelar ? (
          <Button type="button" variant="outline" onClick={alCancelar} disabled={enviando}>
            Cancelar
          </Button>
        ) : null}
        <Button type="submit" disabled={enviando}>
          {enviando ? "Enviando…" : "Enviar invitación"}
        </Button>
      </div>
    </form>
  );
}
