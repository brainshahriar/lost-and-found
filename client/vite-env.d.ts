/// <reference types="vite/client" />

interface ImportMetaEnv {
  /**
   * Google OAuth Client ID (ends in .apps.googleusercontent.com).
   *
   * Public by design — it is embedded in the browser bundle. The ID-token flow
   * needs no client secret. Leave it unset to disable Google Sign-In entirely.
   */
  readonly VITE_GOOGLE_CLIENT_ID?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
