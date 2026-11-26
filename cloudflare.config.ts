import { bindings, defineConfig, defineWorker } from "cf/config";

export default defineConfig(({ isPreview }) => ({
  worker: defineWorker({
    name: "superate-web",
    entrypoint: "vinext/server/fetch-handler",
    compatibilityDate: "2026-11-25",
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    env: {
      ASSETS: bindings.assets(),
      // Preview builds are isolated from production settings. These are public
      // Supabase client values; no service-role credential is exposed here.
      NEXT_PUBLIC_SUPABASE_URL: isPreview
        ? bindings.text("https://stzziwphennkzqhsenlo.supabase.co")
        : bindings.secret(),
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: isPreview
        ? bindings.text("sb_publishable_SHjo5AYa0UfYNpLzjNhgkg_OvQsTG_6")
        : bindings.secret(),
    },
  }),
}));
