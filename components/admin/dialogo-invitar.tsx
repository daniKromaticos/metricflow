"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { ClienteAsignable } from "@/lib/admin/tipos";
import { FormularioInvitar } from "./formulario-invitar";

/** Botón «+ Invitar usuario» que abre el formulario de invitación en un modal. */
export function DialogoInvitar({
  clientes,
  deshabilitado = false,
}: {
  clientes: ClienteAsignable[];
  deshabilitado?: boolean;
}) {
  const [abierto, setAbierto] = useState(false);
  const cerrar = () => setAbierto(false);

  return (
    <>
      <Button onClick={() => setAbierto(true)} disabled={deshabilitado}>
        <Plus aria-hidden="true" />
        Invitar usuario
      </Button>
      <Dialog open={abierto} onOpenChange={setAbierto}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Invitar usuario</DialogTitle>
            <DialogDescription>
              Recibirá un correo para fijar su contraseña. Podrás cambiar sus permisos después.
            </DialogDescription>
          </DialogHeader>
          {/* Se monta al abrir: cada apertura empieza con el formulario vacío. */}
          {abierto ? (
            <FormularioInvitar clientes={clientes} alInvitar={cerrar} alCancelar={cerrar} />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
