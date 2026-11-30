// Respuestas de la Graph API (Marketing API) con la forma real, anonimizadas (IDs y nombres ficticios).

export const TOKEN_FALSO = "EAAGtokenFalsoDePruebas1234567890abcdef";

export const cuentasPagina1 = {
  data: [
    {
      account_id: "1234567890",
      name: "Tienda Ejemplo",
      currency: "EUR",
      business: { name: "Agencia Ejemplo BM", id: "555" },
      id: "act_1234567890",
    },
  ],
  paging: {
    cursors: { before: "QVFI", after: "QVFJ" },
    // Meta incluye access_token en next cuando el token se envió como parámetro.
    next: "https://graph.facebook.com/v26.0/me/adaccounts?access_token=EAAGtokenFalsoDePruebas1234567890abcdef&fields=account_id&after=QVFJ",
  },
};
export const cuentasPagina2 = {
  data: [{ account_id: "9876543210", name: "Otra Cuenta", currency: "USD", id: "act_9876543210" }],
  paging: { cursors: { before: "QVFK", after: "QVFL" } },
};

export const infoCuenta = { currency: "EUR", timezone_name: "Europe/Madrid", id: "act_1234567890" };

/** Campaña con "purchase" y también su duplicado de píxel: no deben sumarse. */
export const filaConAmbasCompras = {
  campaign_id: "120200000000001",
  campaign_name: "Rebajas | Conversión",
  objective: "OUTCOME_SALES",
  spend: "152.34",
  impressions: "20450",
  reach: "15200",
  inline_link_clicks: "410",
  actions: [
    { action_type: "link_click", value: "410" },
    { action_type: "offsite_conversion.fb_pixel_purchase", value: "7" },
    { action_type: "purchase", value: "7" },
    { action_type: "lead", value: "2" },
  ],
  action_values: [
    { action_type: "offsite_conversion.fb_pixel_purchase", value: "620.5" },
    { action_type: "purchase", value: "620.5" },
  ],
  date_start: "2026-11-20",
  date_stop: "2026-11-20",
};

/** Solo el evento de píxel (sin "purchase"). */
export const filaSoloPixel = {
  campaign_id: "120200000000002",
  campaign_name: "Remarketing",
  objective: "OUTCOME_SALES",
  spend: "30.00",
  impressions: "5000",
  reach: "3100",
  inline_link_clicks: "90",
  actions: [{ action_type: "offsite_conversion.fb_pixel_purchase", value: "3" }],
  action_values: [{ action_type: "offsite_conversion.fb_pixel_purchase", value: "210" }],
  date_start: "2026-11-20",
  date_stop: "2026-11-20",
};

/** Sin acciones ni clics (Meta omite los campos vacíos) ni objetivo. */
export const filaSinAcciones = {
  campaign_id: "120200000000003",
  campaign_name: "Notoriedad",
  spend: "10",
  impressions: "1200",
  reach: "1000",
  date_start: "2026-11-21",
  date_stop: "2026-11-21",
};

export const insightsDiarios = {
  data: [filaConAmbasCompras, filaSoloPixel, filaSinAcciones],
  paging: { cursors: { before: "a", after: "b" } },
};

export const alcanceCuenta = (reach: string) => ({
  data: [{ reach, date_start: "2026-11-20", date_stop: "2026-11-26" }],
});

export const errorToken = {
  error: {
    message: "Error validating access token: Session has expired",
    type: "OAuthException",
    code: 190,
    error_subcode: 463,
    fbtrace_id: "AbC123",
  },
};
export const errorPermisos = {
  error: {
    message: "(#200) Ad account owner has NOT grant ads_management or ads_read permission",
    type: "OAuthException",
    code: 200,
    fbtrace_id: "AbC124",
  },
};
export const errorLimite = {
  error: {
    message: "(#17) User request limit reached",
    type: "OAuthException",
    code: 17,
    error_subcode: 2446079,
    fbtrace_id: "AbC125",
  },
};

// --- Tabla de campañas: results, clics, visitas, campañas y alcance por campaña ---

/** `results` con attribution_windows (forma real de la v26.0). */
export const filaConResultados = {
  campaign_id: "120200000000010",
  campaign_name: "Tráfico | Web",
  objective: "OUTCOME_TRAFFIC",
  spend: "80.10",
  impressions: "9000",
  reach: "6000",
  inline_link_clicks: "300",
  clicks: "450",
  instagram_profile_visits: "12",
  actions: [
    { action_type: "link_click", value: "300" },
    { action_type: "landing_page_view", value: "210" },
    // Misma conversión duplicada: no debe sumarse con landing_page_view.
    { action_type: "omni_landing_page_view", value: "210" },
  ],
  results: [
    {
      indicator: "actions:omni_landing_page_view",
      values: [{ value: "210", attribution_windows: ["7d_click", "1d_view"] }],
    },
  ],
  date_start: "2026-11-22",
  date_stop: "2026-11-22",
};

/** `results` sin attribution_windows. */
export const filaResultadosSinVentanas = {
  ...filaConResultados,
  campaign_id: "120200000000011",
  results: [{ indicator: "profile_visit_view", values: [{ value: "35" }] }],
};

/** `results` vacío o sin valores; clics e IG ausentes. */
export const filaResultadosVacios = {
  ...filaConResultados,
  campaign_id: "120200000000012",
  clicks: undefined,
  instagram_profile_visits: undefined,
  actions: undefined,
  results: [],
};
export const filaResultadosSinValores = {
  ...filaResultadosVacios,
  campaign_id: "120200000000013",
  results: [{ indicator: "actions:omni_landing_page_view", values: [] }],
};

export const campanasPagina1 = {
  data: [
    {
      id: "120200000000010",
      name: "Tráfico | Web",
      effective_status: "ACTIVE",
      daily_budget: "2550",
    },
    {
      id: "120200000000011",
      name: "Perfil",
      effective_status: "CAMPAIGN_PAUSED",
      lifetime_budget: "100000",
    },
    {
      id: "120200000000012",
      name: "Con conjuntos",
      effective_status: "WITH_ISSUES",
      daily_budget: "0",
      lifetime_budget: "0",
    },
  ],
  paging: {
    cursors: { before: "c1", after: "c2" },
    next: "https://graph.facebook.com/v26.0/act_1234567890/campaigns?access_token=EAAGtokenFalsoDePruebas1234567890abcdef&fields=id&after=c2",
  },
};
export const campanasPagina2 = {
  data: [
    { id: "120200000000013", name: "Vieja", effective_status: "DELETED" },
    { id: "120200000000014", name: "En revisión", effective_status: "PENDING_REVIEW" },
  ],
  paging: { cursors: { before: "c3", after: "c4" } },
};

export const alcancePorCampanaPagina1 = {
  data: [
    {
      campaign_id: "120200000000010",
      reach: "5100",
      date_start: "2026-11-01",
      date_stop: "2026-11-26",
    },
  ],
  paging: {
    cursors: { before: "r1", after: "r2" },
    next: "https://graph.facebook.com/v26.0/act_1234567890/insights?access_token=EAAGtokenFalsoDePruebas1234567890abcdef&level=campaign&fields=campaign_id,reach&after=r2",
  },
};
export const alcancePorCampanaPagina2 = {
  data: [
    {
      campaign_id: "120200000000011",
      reach: "800",
      date_start: "2026-11-01",
      date_stop: "2026-11-26",
    },
  ],
  paging: { cursors: { before: "r3", after: "r4" } },
};
