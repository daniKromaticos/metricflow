"use client";

import { ChevronDown, LogOut } from "lucide-react";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ETIQUETA_ROL } from "@/components/admin/etiquetas";
import { cerrarSesion } from "@/lib/auth/acciones";
import type { Rol } from "@/lib/contracts";

/** Dos iniciales a partir de la parte local del email (ana.perez@… → AP). */
export function iniciales(email: string) {
  const partes = (email.split("@")[0] ?? "").split(/[._-]+/).filter(Boolean);
  const letras =
    partes.length >= 2 ? `${partes[0]![0]}${partes[1]![0]}` : (partes[0] ?? "?").slice(0, 2);
  return letras.toUpperCase();
}

/** Botón con las iniciales que abre la cuenta: email, rol y cerrar sesión (con confirmación). */
export function MenuUsuario({ email, rol }: { email: string; rol: Rol }) {
  const [confirmando, setConfirmando] = useState(false);
  const [saliendo, iniciar] = useTransition();

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              className="h-9 gap-1.5 px-1.5"
              aria-label={`Cuenta de ${email}`}
              disabled={saliendo}
            />
          }
        >
          <span
            aria-hidden="true"
            className="flex size-7 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground"
          >
            {iniciales(email)}
          </span>
          <ChevronDown aria-hidden="true" className="size-4 text-muted-foreground" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          <div className="flex flex-col gap-0.5 px-1.5 py-1.5">
            <span className="truncate text-sm font-medium" title={email}>
              {email}
            </span>
            <span className="text-xs text-muted-foreground">{ETIQUETA_ROL[rol]}</span>
          </div>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            // Tras cerrarse el menú: así el foco y el bloqueo de scroll no se pegan.
            onClick={() => setTimeout(() => setConfirmando(true), 0)}
          >
            <LogOut aria-hidden="true" />
            Cerrar sesión
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <AlertDialog
        open={confirmando}
        onOpenChange={(abierto) => {
          if (!saliendo) setConfirmando(abierto); // mientras sale, no se cierra a medias
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Cerrar sesión?</AlertDialogTitle>
            <AlertDialogDescription>
              Tendrás que volver a entrar con tu email y contraseña.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={saliendo}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={saliendo}
              onClick={() => iniciar(() => cerrarSesion())}
            >
              {saliendo ? "Saliendo…" : "Cerrar sesión"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
