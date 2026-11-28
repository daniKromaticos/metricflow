/**
 * Límites y tipos permitidos del logo de un cliente. Sin dependencias de servidor: los usa
 * también el formulario (validación previa en el navegador). Los valores deben coincidir con
 * los checks de `client_logos` en db/schema.ts (lo comprueba logo.test.ts).
 */

/** Tamaño máximo en bytes (cabe en el límite de 1 MB de las Server Actions). */
export const LOGO_MAX_BYTES = 256 * 1024;

export const LOGO_MIMES = ["image/png", "image/jpeg", "image/webp"] as const;
export type LogoMime = (typeof LOGO_MIMES)[number];
