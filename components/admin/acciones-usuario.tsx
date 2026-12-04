"use client";

import { MoreHorizontal } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useState, useTransition } from "react";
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
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  actualizarUsuarioAccion,
  desactivarUsuarioAccion,
  generarEnlaceAccesoAccion,
  reactivarUsuarioAccion,
  reenviarInvitacionAccion,
} from "@/lib/admin/acciones";
import type { ClienteAsignable, UsuarioListado } from "@/lib/admin/tipos";
import { Input } from "@/components/ui/input";
import { CamposAcceso } from "./campos-acceso";
import { type ValorAcceso, validarAcceso } from "./etiquetas";

/**
 * Acciones de una fila: editar permisos, reenviar invitación, desactivar o reactivar.
 * El servidor vuelve a comprobar todo (rol admin, auto-bloqueo, admins de arranque):
 * esto solo evita ofrecer lo que se va a rechazar.
 */
export function AccionesUsuario({
  usuario,
  clientes,
  esYo,
}: {
  usuario: UsuarioListado & { id: string };
  clientes: ClienteAsignable[];
  /** La fila es la del admin que mira el panel. */
  esYo: boolean;
}) {
  const router = useRouter();
  const [editando, setEditando] = useState(false);
  const [confirmando, setConfirmando] = useState(false);
  const [enlace, setEnlace] = useState<string | null>(null);
  const [ocupado, iniciar] = useTransition();

  const desactivado = usuario.estado === "desactivado";

  /** Abre un diálogo tras cerrarse el menú: así el foco y el bloqueo de scroll no se pegan. */
  function despues(abrir: () => void) {
    setTimeout(abrir, 0);
  }

  function generarEnlace() {
    iniciar(async () => {
      const r = await generarEnlaceAccesoAccion(usuario.id);
      // El enlace es un secreto: solo va al diálogo, nunca a un toast.
      if (r.ok) setEnlace(r.enlace);
      else toast.error(r.mensaje);
    });
  }

  function ejecutar(
    operacion: () => Promise<{ ok: true } | { ok: false; mensaje: string }>,
    titulo: string,
  ) {
    iniciar(async () => {
      const r = await operacion();
      if (!r.ok) toast.error(r.mensaje);
      else {
        toast.success(titulo, { description: usuario.email });
        router.refresh();
      }
      setConfirmando(false);
    });
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon"
              aria-label={`Acciones para ${usuario.email}`}
              disabled={ocupado}
            />
          }
        >
          <MoreHorizontal aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-52">
          <DropdownMenuItem onClick={() => despues(() => setEditando(true))}>
            Editar permisos
          </DropdownMenuItem>
          {desactivado ? null : (
            <DropdownMenuItem onClick={generarEnlace}>Generar enlace de acceso</DropdownMenuItem>
          )}
          {usuario.estado === "pendiente" ? (
            <DropdownMenuItem
              onClick={() =>
                ejecutar(() => reenviarInvitacionAccion(usuario.id), "Invitación reenviada")
              }
            >
              Reenviar invitación
            </DropdownMenuItem>
          ) : null}
          {desactivado || !esYo ? <DropdownMenuSeparator /> : null}
          {desactivado ? (
            <DropdownMenuItem
              onClick={() => ejecutar(() => reactivarUsuarioAccion(usuario.id), "Usuario activado")}
            >
              Reactivar
            </DropdownMenuItem>
          ) : esYo ? null : (
            <DropdownMenuItem
              variant="destructive"
              onClick={() => despues(() => setConfirmando(true))}
            >
              Desactivar
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <AlertDialog open={confirmando} onOpenChange={setConfirmando}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Desactivar a {usuario.email}?</AlertDialogTitle>
            <AlertDialogDescription>
              Perderá el acceso de inmediato y no podrá volver a iniciar sesión. Podrás reactivarlo
              cuando quieras.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() =>
                ejecutar(() => desactivarUsuarioAccion(usuario.id), "Usuario desactivado")
              }
            >
              Desactivar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {enlace ? (
        <DialogoEnlace email={usuario.email} enlace={enlace} alCerrar={() => setEnlace(null)} />
      ) : null}

      {editando ? (
        <DialogoEditar
          usuario={usuario}
          clientes={clientes}
          esYo={esYo}
          alCerrar={() => setEditando(false)}
        />
      ) : null}
    </div>
  );
}

function DialogoEditar({
  usuario,
  clientes,
  esYo,
  alCerrar,
}: {
  usuario: UsuarioListado & { id: string };
  clientes: ClienteAsignable[];
  esYo: boolean;
  alCerrar: () => void;
}) {
  const router = useRouter();
  const [acceso, setAcceso] = useState<ValorAcceso>({
    rol: usuario.rol,
    clienteId: usuario.clienteId,
    clientesAdicionales: usuario.clientesAdicionales.map((c) => c.id),
  });
  const [error, setError] = useState<string | null>(null);
  const [guardando, iniciar] = useTransition();

  function guardar() {
    const validado = validarAcceso(usuario.email, acceso);
    if (!validado.ok) {
      setError(validado.mensaje);
      return;
    }
    setError(null);
    iniciar(async () => {
      const d = validado.datos;
      const cambios =
        d.rol === "cliente"
          ? { rol: d.rol, clienteId: d.clienteId, clientesAdicionales: d.clientesAdicionales }
          : { rol: d.rol };
      const r = await actualizarUsuarioAccion(usuario.id, cambios);
      if (!r.ok) {
        toast.error(r.mensaje);
        return;
      }
      toast.success("Permisos actualizados", { description: usuario.email });
      router.refresh();
      alCerrar();
    });
  }

  return (
    <Dialog open onOpenChange={(abierto) => (abierto ? null : alCerrar())}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Editar permisos</DialogTitle>
          <DialogDescription>{usuario.email}</DialogDescription>
        </DialogHeader>
        <CamposAcceso
          idBase={`editar-${usuario.id}`}
          valor={acceso}
          onChange={setAcceso}
          clientes={clientes}
          deshabilitado={guardando}
          rolesBloqueados={esYo ? ["equipo", "cliente"] : []}
        />
        {esYo ? (
          <p className="text-xs text-muted-foreground">
            No puedes quitarte el rol de admin a ti mismo.
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <DialogFooter>
          <Button variant="outline" onClick={alCerrar} disabled={guardando}>
            Cancelar
          </Button>
          <Button onClick={guardar} disabled={guardando}>
            {guardando ? "Guardando…" : "Guardar cambios"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Muestra el enlace una sola vez; al cerrar, el padre lo descarta del estado. */
function DialogoEnlace({
  email,
  enlace,
  alCerrar,
}: {
  email: string;
  enlace: string;
  alCerrar: () => void;
}) {
  const [copiado, setCopiado] = useState<"si" | "no" | null>(null);

  async function copiar() {
    try {
      await navigator.clipboard.writeText(enlace);
      setCopiado("si");
    } catch {
      setCopiado("no");
    }
  }

  return (
    <Dialog open onOpenChange={(abierto) => (abierto ? null : alCerrar())}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Enlace de acceso</DialogTitle>
          <DialogDescription>
            Este enlace permite entrar como {email} y crear su contraseña. Es de un solo uso y
            caduca en unas horas. Envíaselo solo a esa persona por un canal privado.
          </DialogDescription>
        </DialogHeader>
        <div className="flex gap-2">
          <Input
            readOnly
            value={enlace}
            aria-label="Enlace generado"
            onFocus={(e) => e.currentTarget.select()}
            className="h-9"
          />
          <Button variant="outline" onClick={copiar}>
            Copiar
          </Button>
        </div>
        <div aria-live="polite" className="text-sm">
          {copiado === "si" ? <p role="status">Enlace copiado.</p> : null}
          {copiado === "no" ? (
            <p role="alert" className="text-destructive">
              No se pudo copiar: selecciónalo y cópialo a mano.
            </p>
          ) : null}
        </div>
        <p className="text-xs text-muted-foreground">
          No se guarda en ningún sitio: al cerrar esta ventana no podrás verlo de nuevo.
        </p>
        <DialogFooter>
          <Button onClick={alCerrar}>Cerrar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
