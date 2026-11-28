"use client";

import { ImagePlus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { LogoCliente } from "@/components/clientes/logo-cliente";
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
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { quitarLogoCliente, subirLogoCliente } from "@/lib/clientes/acciones-logo";
import { LOGO_MAX_BYTES, LOGO_MIMES } from "@/lib/clientes/logo-limites";
import { BarraCarga } from "@/components/marca/barra-carga";

const ACCEPT = LOGO_MIMES.join(",");

/** Aviso previo al envío; null si el archivo es aceptable. El servidor lo revalida todo. */
export function avisoDeArchivo(archivo: { size: number; type: string }): string | null {
  // Tipo vacío: algunos navegadores no lo informan; decide el servidor por el contenido.
  if (archivo.type !== "" && !(LOGO_MIMES as readonly string[]).includes(archivo.type)) {
    return "Usa una imagen PNG, JPEG o WebP (no se admiten SVG ni GIF).";
  }
  if (archivo.size > LOGO_MAX_BYTES) {
    return `El logo pesa ${Math.ceil(archivo.size / 1024)} KB: el máximo es ${LOGO_MAX_BYTES / 1024} KB.`;
  }
  return null;
}

/** Logo del cliente: vista previa, subir o reemplazar, y quitar. Solo se monta para la agencia. */
export function TarjetaLogo({
  clientId,
  slug,
  nombre,
  logoVersion,
}: {
  clientId: string;
  slug: string;
  nombre: string;
  logoVersion: string | null;
}) {
  const router = useRouter();
  const entrada = useRef<HTMLInputElement>(null);
  const [archivo, setArchivo] = useState<File | null>(null);
  const [vistaPrevia, setVistaPrevia] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const [ocupado, iniciar] = useTransition();

  // La URL de la vista previa se crea al elegir el archivo; aquí solo se libera.
  useEffect(() => {
    return () => {
      if (vistaPrevia) URL.revokeObjectURL(vistaPrevia);
    };
  }, [vistaPrevia]);

  function limpiarSeleccion() {
    setArchivo(null);
    setVistaPrevia(null);
    if (entrada.current) entrada.current.value = "";
  }

  function alElegir(evento: React.ChangeEvent<HTMLInputElement>) {
    const elegido = evento.target.files?.[0] ?? null;
    if (!elegido) return limpiarSeleccion();
    const problema = avisoDeArchivo(elegido);
    setAviso(problema);
    if (problema) return limpiarSeleccion();
    setArchivo(elegido);
    setVistaPrevia(URL.createObjectURL(elegido));
  }

  function subir() {
    if (!archivo) return;
    const formData = new FormData();
    formData.set("logo", archivo);
    iniciar(async () => {
      const r = await subirLogoCliente(clientId, formData);
      if (!r.ok) {
        toast.error(r.mensaje);
        return;
      }
      toast.success("Logo guardado.");
      limpiarSeleccion();
      router.refresh();
    });
  }

  function quitar() {
    iniciar(async () => {
      const r = await quitarLogoCliente(clientId);
      setConfirmando(false);
      if (!r.ok) {
        toast.error(r.mensaje);
        return;
      }
      toast.success("Logo quitado.");
      router.refresh();
    });
  }

  const tieneLogo = logoVersion !== null;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Logo del cliente</CardTitle>
        <CardDescription>
          Se muestra junto al nombre del cliente en el tablero y en la cartera. PNG, JPEG o WebP de
          hasta {LOGO_MAX_BYTES / 1024} KB; el fondo transparente funciona bien.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex items-center gap-4">
          {vistaPrevia ? (
            <span className="inline-flex h-16 min-w-16 max-w-48 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted ring-1 ring-foreground/10">
              {/* eslint-disable-next-line @next/next/no-img-element -- vista previa local (blob:) */}
              <img
                src={vistaPrevia}
                alt={`Vista previa del nuevo logo de ${nombre}`}
                className="h-full w-auto max-w-48 object-contain p-1"
              />
            </span>
          ) : (
            <LogoCliente
              nombre={nombre}
              slug={slug}
              logoVersion={logoVersion}
              tamano="md"
              className="h-16 min-w-16"
            />
          )}
          <p className="text-sm text-muted-foreground">
            {archivo
              ? `Nuevo logo: ${archivo.name} (${Math.ceil(archivo.size / 1024)} KB). Aún no se ha guardado.`
              : tieneLogo
                ? "Logo actual."
                : "Sin logo: se muestra la inicial del cliente."}
          </p>
        </div>

        <input
          ref={entrada}
          type="file"
          accept={ACCEPT}
          onChange={alElegir}
          disabled={ocupado}
          aria-label="Archivo del logo"
          aria-describedby={aviso ? "aviso-logo" : undefined}
          className="sr-only"
          tabIndex={-1}
        />
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="outline" onClick={() => entrada.current?.click()} disabled={ocupado}>
            <ImagePlus aria-hidden="true" />
            {archivo ? "Elegir otro archivo" : tieneLogo ? "Reemplazar logo" : "Elegir imagen"}
          </Button>
          {archivo ? (
            <>
              <Button onClick={subir} disabled={ocupado}>
                {ocupado ? "Subiendo…" : tieneLogo ? "Subir y reemplazar" : "Subir logo"}
              </Button>
              <Button variant="ghost" onClick={limpiarSeleccion} disabled={ocupado}>
                Cancelar
              </Button>
            </>
          ) : null}
          {tieneLogo && !archivo ? (
            <Button variant="ghost" onClick={() => setConfirmando(true)} disabled={ocupado}>
              <Trash2 aria-hidden="true" />
              Quitar logo
            </Button>
          ) : null}
        </div>

        <div aria-live="polite">
          {aviso ? (
            <p id="aviso-logo" role="alert" className="text-sm text-destructive">
              {aviso}
            </p>
          ) : null}
        </div>
      </CardContent>

      <AlertDialog open={confirmando} onOpenChange={setConfirmando}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Quitar el logo de {nombre}?</AlertDialogTitle>
            <AlertDialogDescription>
              Se borrará la imagen y volverá a mostrarse la inicial del cliente. Puedes subir otra
              cuando quieras.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={ocupado}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={ocupado}
              onClick={(e) => {
                e.preventDefault();
                quitar();
              }}
            >
              {ocupado ? "Quitando…" : "Quitar logo"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}

export function TarjetaLogoCargando() {
  return (
    <>
      <BarraCarga />
      <Skeleton className="h-52 rounded-xl" role="status" aria-label="Cargando logo" />
    </>
  );
}
