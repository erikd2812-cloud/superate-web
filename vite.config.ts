import { defineConfig } from "vite";
import vinext from "vinext";
import { cloudflare } from "@cloudflare/vite-plugin";

// These are public Supabase client settings. NEXT_PUBLIC_* values must be
// embedded in browser bundles at build time; Worker secret bindings alone
// are only available at runtime and cannot initialize the browser client.
const supabasePublicEnv = {
  "process.env.NEXT_PUBLIC_SUPABASE_URL": JSON.stringify("https://stzziwphennkzqhsenlo.supabase.co"),
  "process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY": JSON.stringify("sb_publishable_SHjo5AYa0UfYNpLzjNhgkg_OvQsTG_6"),
};

export default defineConfig({
  define: supabasePublicEnv,
  plugins: [
    vinext(),
    cloudflare({
      viteEnvironment: {
        name: "rsc",
        childEnvironments: ["ssr"],
      },
    }),
  ],
});
