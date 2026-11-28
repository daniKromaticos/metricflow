"use client";

import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { type Rol, SECCIONES_TABLERO, type SeccionTablero } from "@/lib/contracts";
import type { ClienteAsignable } from "@/lib/admin/tipos";
import {
  DESCRIPCION_ROL,
  ETIQUETA_ROL,
  ETIQUETA_SECCION,
  SECCIONES_PROXIMAMENTE,
  type ValorAcceso,
} from "./etiquetas";

const ROLES: Rol[] = ["admin", "equipo", "cliente"];

/**
 * Rol, cliente y secciones de un usuario. Controlado: lo usan el formulario de invitación y el
 * diálogo de edición. Los campos de cliente solo existen con el rol «cliente».
 */
export function CamposAcceso({
  idBase,
  valor,
  onChange,
  clientes,
  deshabilitado = false,
  rolesBloqueados = [],
}: {
  /** Prefijo único para ids (puede haber varios formularios en la página). */
  idBase: string;
  valor: ValorAcceso;
  onChange: (nuevo: ValorAcceso) => void;
  clientes: ClienteAsignable[];
  deshabilitado?: boolean;
  /** Roles que no se pueden elegir (p. ej. un admin editándose a sí mismo). */
  rolesBloqueados?: Rol[];
}) {
  const idCliente = `${idBase}-cliente`;

  function elegirRol(rol: Rol) {
    onChange(rol === "cliente" ? { ...valor, rol } : { rol, clienteId: null, secciones: [] });
  }

  function alternarSeccion(seccion: SeccionTablero, marcada: boolean) {
    const secciones = marcada
      ? SECCIONES_TABLERO.filter((s) => s === seccion || valor.secciones.includes(s))
      : valor.secciones.filter((s) => s !== seccion);
    onChange({ ...valor, secciones });
  }

  return (
    <div className="flex flex-col gap-5">
      <fieldset className="flex flex-col gap-2" disabled={deshabilitado}>
        <legend className="mb-1 text-sm font-medium">Rol</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {ROLES.map((rol) => {
            const bloqueado = rolesBloqueados.includes(rol);
            return (
              <label
                key={rol}
                className="flex cursor-pointer items-start gap-2 rounded-lg border p-3 text-sm has-checked:border-primary has-checked:bg-primary/5 has-disabled:cursor-not-allowed has-disabled:opacity-50 has-focus-visible:ring-3 has-focus-visible:ring-ring/50"
              >
                <input
                  type="radio"
                  name={`${idBase}-rol`}
                  value={rol}
                  checked={valor.rol === rol}
                  disabled={bloqueado}
                  onChange={() => elegirRol(rol)}
                  className="mt-0.5 accent-primary"
                />
                <span className="flex flex-col gap-0.5">
                  <span className="font-medium">{ETIQUETA_ROL[rol]}</span>
                  <span className="text-xs text-muted-foreground">{DESCRIPCION_ROL[rol]}</span>
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      {valor.rol === "cliente" ? (
        <>
          <div className="flex flex-col gap-1.5">
            <Label id={`${idCliente}-etiqueta`}>Cliente</Label>
            <Select
              value={valor.clienteId}
              onValueChange={(v) => onChange({ ...valor, clienteId: v })}
              items={clientes.map((c) => ({ value: c.id, label: c.nombre }))}
              disabled={deshabilitado}
            >
              <SelectTrigger
                id={idCliente}
                aria-labelledby={`${idCliente}-etiqueta`}
                className="h-9 w-full sm:max-w-sm"
              >
                <SelectValue placeholder="Elige un cliente" />
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                {clientes.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.nombre}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {clientes.length === 0 ? (
              <p className="text-xs text-muted-foreground">No hay clientes activos todavía.</p>
            ) : null}
          </div>

          <fieldset className="flex flex-col gap-2" disabled={deshabilitado}>
            <legend className="mb-1 text-sm font-medium">Secciones que puede ver</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {SECCIONES_TABLERO.map((seccion) => {
                const proximamente = SECCIONES_PROXIMAMENTE.includes(seccion);
                return (
                  <label
                    key={seccion}
                    className="flex items-start gap-2 text-sm has-[[aria-disabled=true]]:cursor-not-allowed has-[[aria-disabled=true]]:text-muted-foreground"
                  >
                    <Checkbox
                      checked={!proximamente && valor.secciones.includes(seccion)}
                      disabled={proximamente}
                      onCheckedChange={(marcada) => alternarSeccion(seccion, marcada)}
                      className="mt-0.5"
                    />
                    <span className="flex flex-col">
                      <span>
                        {ETIQUETA_SECCION[seccion]}
                        {proximamente ? (
                          <span className="ml-2 text-xs text-muted-foreground">Próximamente</span>
                        ) : null}
                      </span>
                      {seccion === "resumen" ? (
                        <span className="text-xs text-muted-foreground">
                          El Resumen incluye KPI de SEO, tráfico orgánico y GEO.
                        </span>
                      ) : null}
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        </>
      ) : null}
    </div>
  );
}
