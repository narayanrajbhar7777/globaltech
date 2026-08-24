/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Base URL of the backend, without a trailing /api. Empty in dev (proxied). */
  readonly VITE_API_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
