"use client";

import { RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { formatearEntero } from "@/components/tablero/formato";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { MetaCuentaPublicitaria, OrigenCredencialMeta } from "@/lib/contracts";
import {
  conectarCuentaMetaAds,
  listarCuentasMetaAdsDeCliente,
  sincronizarClienteMetaAds,
  verificarCredencialMetaAds,
} from "@/lib/sources/acciones-meta-ads";

/** "Nombre · Negocio · id" (el negocio se omite si Meta no lo informa). */
const etiquetaCuenta = (c: MetaCuentaPublicitaria) =>
  [c.nombre, c.negocio, c.id].filter(Boolean).join(" · ");

/** Credencial a enviar: el secreto de la app solo si se escribió. */
const armarCredencial = (token: string, appSecret: string) => ({
  token: token.trim(),
  ...(appSecret.trim() ? { appSecret: appSecret.trim() } : {}),
});

type Aviso = { tipo: "ok" | "error"; texto: string };
type Vista = "inicio" | "token" | "cambiar";

/** Mensaje de resultado (error con foco, ok como estado) para los flujos de credencial. */
function AvisoCredencial({ aviso }: { aviso: Aviso | null }) {
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (aviso?.tipo === "error") ref.current?.focus();
  }, [aviso]);
  return (
    <div aria-live="polite">
      {aviso ? (
        <p
          ref={ref}
          tabIndex={-1}
          role={aviso.tipo === "error" ? "alert" : "status"}
          className={
            aviso.tipo === "error"
              ? "text-sm text-destructive outline-none"
              : "text-sm outline-none"
          }
        >
          {aviso.texto}
        </p>
      ) : null}
    </div>
  );
}

/** Pasa la conexión del cliente a la credencial de la agencia (misma cuenta), tras confirmar. */
export function UsarCredencialAgencia({
  clientId,
  cuentaActual,
}: {
  clientId: string;
  cuentaActual: string;
}) {
  const router = useRouter();
  const [confirmando, setConfirmando] = useState(false);
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const [pendiente, iniciar] = useTransition();

  function usar() {
    setAviso(null);
    iniciar(async () => {
      const r = await conectarCuentaMetaAds(clientId, cuentaActual, "agencia");
      setAviso(
        r.ok
          ? {
              tipo: "ok",
              texto: "Ahora se usa la credencial de la agencia. Sincroniza para traer los datos.",
            }
          : { tipo: "error", texto: r.mensaje },
      );
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-2">
      <div>
        <Button variant="outline" onClick={() => setConfirmando(true)} disabled={pendiente}>
          {pendiente ? "Cambiando…" : "Usar la credencial de la agencia"}
        </Button>
      </div>
      <AvisoCredencial aviso={aviso} />
      <AlertDialog open={confirmando} onOpenChange={setConfirmando}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Usar la credencial de la agencia?</AlertDialogTitle>
            <AlertDialogDescription>
              Se dejará de usar y se borrará el token propio del cliente. La cuenta actual se leerá
              con el usuario del sistema de la agencia, que debe tener acceso a ella.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={usar}>Usar la de la agencia</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** Selector nativo de cuenta, asociado a su etiqueta. */
function SelectorCuenta({
  cuentas,
  valor,
  onCambio,
  deshabilitado,
  id,
}: {
  cuentas: MetaCuentaPublicitaria[];
  valor: string;
  onCambio: (v: string) => void;
  deshabilitado: boolean;
  id: string;
}) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>Cuenta publicitaria de Meta</Label>
      <select
        id={id}
        value={valor}
        onChange={(e) => onCambio(e.target.value)}
        disabled={deshabilitado}
        className="h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50 sm:max-w-xl dark:bg-input/30"
      >
        <option value="">Elige una cuenta publicitaria</option>
        {cuentas.map((c) => (
          <option key={c.id} value={c.id}>
            {etiquetaCuenta(c)}
          </option>
        ))}
      </select>
    </div>
  );
}

/** Flujo de «Token propio del cliente»: verificar, elegir cuenta y conectar. */
export function PanelTokenCliente({
  clientId,
  cuentaActual,
  habilitada,
  diasGuardados,
  credencialGuardada,
}: {
  clientId: string;
  cuentaActual: string | null;
  habilitada: boolean;
  diasGuardados: number;
  credencialGuardada: OrigenCredencialMeta;
}) {
  const router = useRouter();
  const conectadaConToken = credencialGuardada === "cliente" && cuentaActual !== null;
  const [vista, setVista] = useState<Vista>(conectadaConToken ? "inicio" : "token");
  const [token, setToken] = useState("");
  const [appSecret, setAppSecret] = useState("");
  const [cuentas, setCuentas] = useState<MetaCuentaPublicitaria[] | null>(null);
  const [elegida, setElegida] = useState("");
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const [ocupado, iniciar] = useTransition();
  const [sincronizando, iniciarSync] = useTransition();
  const bloqueado = ocupado || sincronizando;

  const usaToken = vista === "token";
  const borraHistorico = cuentaActual !== null && elegida !== cuentaActual && diasGuardados > 0;

  function limpiarSecretos() {
    setToken("");
    setAppSecret("");
  }

  function empezar(v: Vista) {
    setAviso(null);
    setCuentas(null);
    setElegida("");
    limpiarSecretos();
    setVista(v);
    if (v === "cambiar") {
      iniciar(async () => {
        const r = await listarCuentasMetaAdsDeCliente(clientId);
        if (!r.ok) setAviso({ tipo: "error", texto: r.mensaje });
        else setCuentas(r.cuentas);
      });
    }
  }

  function verificar() {
    setAviso(null);
    const credencial = armarCredencial(token, appSecret);
    iniciar(async () => {
      const r = await verificarCredencialMetaAds(credencial);
      if (!r.ok) {
        setCuentas(null);
        setAviso({ tipo: "error", texto: r.mensaje });
        return;
      }
      setCuentas(r.cuentas);
      setElegida(r.cuentas.some((c) => c.id === cuentaActual) ? (cuentaActual ?? "") : "");
    });
  }

  function conectar() {
    if (!elegida) return;
    const cuentaId = elegida;
    const credencial = usaToken ? armarCredencial(token, appSecret) : undefined;
    setAviso(null);
    iniciar(async () => {
      const r = await conectarCuentaMetaAds(clientId, cuentaId, credencial);
      // Los secretos no se conservan en pantalla, vaya bien o mal.
      limpiarSecretos();
      if (!r.ok) {
        setAviso({ tipo: "error", texto: r.mensaje });
        return;
      }
      setCuentas(null);
      setElegida("");
      setVista("inicio");
      setAviso({
        tipo: "ok",
        texto:
          r.cambio === "sin_cambios"
            ? "Esa cuenta ya estaba conectada."
            : r.cambio === "cambiada"
              ? "Cuenta cambiada. Se borraron los datos de la anterior: sincroniza para traer los nuevos."
              : "Conexión guardada. Sincroniza para traer los datos.",
      });
      router.refresh();
    });
  }

  function alPulsarConectar() {
    if (borraHistorico) setConfirmando(true);
    else conectar();
  }

  function sincronizar() {
    setAviso(null);
    iniciarSync(async () => {
      const r = await sincronizarClienteMetaAds(clientId);
      if (!r.ok) setAviso({ tipo: "error", texto: r.mensaje });
      else if (r.omitida)
        setAviso({ tipo: "ok", texto: "Otra sincronización más reciente ya actualizó los datos." });
      else
        setAviso({
          tipo: "ok",
          texto: `Sincronizado del ${r.desde} al ${r.hasta}: ${formatearEntero(r.filas)} ${r.filas === 1 ? "fila guardada" : "filas guardadas"}.`,
        });
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-4">
      {vista === "inicio" && cuentaActual !== null ? (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="outline" onClick={sincronizar} disabled={!habilitada || bloqueado}>
              <RefreshCw
                className={sincronizando ? "animate-spin" : undefined}
                aria-hidden="true"
              />
              {sincronizando ? "Sincronizando…" : "Sincronizar ahora"}
            </Button>
            <Button variant="outline" onClick={() => empezar("token")} disabled={bloqueado}>
              Actualizar token
            </Button>
            <Button variant="outline" onClick={() => empezar("cambiar")} disabled={bloqueado}>
              Cambiar de cuenta
            </Button>
          </div>
          <UsarCredencialAgencia clientId={clientId} cuentaActual={cuentaActual} />
        </div>
      ) : null}

      {usaToken ? (
        <form
          className="flex flex-col gap-4"
          autoComplete="off"
          onSubmit={(e) => {
            e.preventDefault();
            if (token.trim() && !bloqueado) verificar();
          }}
        >
          <div className="flex flex-col gap-2">
            <Label htmlFor="meta-token-cliente">Token de acceso</Label>
            <Input
              id="meta-token-cliente"
              type="password"
              autoComplete="off"
              spellCheck={false}
              value={token}
              onChange={(e) => setToken(e.target.value)}
              disabled={bloqueado}
              className="sm:max-w-xl"
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="meta-secreto-cliente">Secreto de la app (opcional)</Label>
            <Input
              id="meta-secreto-cliente"
              type="password"
              autoComplete="off"
              spellCheck={false}
              aria-describedby="ayuda-secreto-meta"
              value={appSecret}
              onChange={(e) => setAppSecret(e.target.value)}
              disabled={bloqueado}
              className="sm:max-w-xl"
            />
            <p id="ayuda-secreto-meta" className="text-xs text-muted-foreground">
              Solo si la app del cliente exige appsecret_proof
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" variant="outline" disabled={!token.trim() || bloqueado}>
              {ocupado && cuentas === null ? "Verificando…" : "Verificar token"}
            </Button>
            {conectadaConToken ? (
              <Button
                type="button"
                variant="ghost"
                onClick={() => empezar("inicio")}
                disabled={bloqueado}
              >
                Cancelar
              </Button>
            ) : null}
          </div>
        </form>
      ) : null}

      {cuentas !== null && vista !== "inicio" ? (
        <div className="flex flex-col gap-2">
          <SelectorCuenta
            id="meta-cuenta-cliente"
            cuentas={cuentas}
            valor={elegida}
            onCambio={setElegida}
            deshabilitado={bloqueado}
          />
          {cuentas.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Este token no tiene acceso a ninguna cuenta publicitaria.
            </p>
          ) : null}
          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={alPulsarConectar} disabled={!elegida || bloqueado}>
              {ocupado ? "Conectando…" : "Conectar"}
            </Button>
            {vista === "cambiar" ? (
              <Button variant="ghost" onClick={() => empezar("inicio")} disabled={bloqueado}>
                Cancelar
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}

      <AvisoCredencial aviso={aviso} />

      <AlertDialog open={confirmando} onOpenChange={setConfirmando}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Cambiar de cuenta publicitaria?</AlertDialogTitle>
            <AlertDialogDescription>
              {`Se borrarán los ${formatearEntero(diasGuardados)} días de datos guardados de la cuenta actual. Los datos de la nueva se traerán en la próxima sincronización.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={conectar}>
              Borrar y cambiar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
