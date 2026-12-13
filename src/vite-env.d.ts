/// <reference types="vite/client" />

/** Dev proxy target configured in vite.config.ts from HERMES_SERVER. */
declare const __HERMES_PROXY_TARGET__: string
/** Optional token prefill from HERMES_TOKEN in the dev environment. */
declare const __HERMES_DEFAULT_TOKEN__: string
/** App version injected from package.json at build time. */
declare const __APP_VERSION__: string
/** ISO timestamp of the current build. */
declare const __BUILD_STAMP__: string
