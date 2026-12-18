export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  /** The single sign-in (D-022). Wrangler secrets in production, .dev.vars locally. */
  AURELLE_USERNAME?: string;
  AURELLE_PASSWORD?: string;
  /** Optional comma-separated allow-list of origins (local dev). Defaults to the request's own origin. */
  APP_ORIGINS?: string;
  /** Free API key from azlabs.ai/account for live grocery prices & store comparison. */
  AZLABS_API_KEY?: string;
}

export interface Device {
  id: string;
  label: string;
}

export type AppEnv = {
  Bindings: Env;
  Variables: { device: Device | null };
};
