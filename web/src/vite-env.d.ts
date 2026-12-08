/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_AGGREGATOR_URL?: string;
  readonly VITE_ORACLE_REALM?: string;
  readonly VITE_VAULT_REALM?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
