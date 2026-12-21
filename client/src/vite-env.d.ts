/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** The API origin in production (for example the Render URL). Empty in development: Vite proxies /api. */
  readonly VITE_API_URL?: string;
}
