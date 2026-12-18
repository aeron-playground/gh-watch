import { defineConfig, fontProviders } from "astro/config";
import starlight from "@astrojs/starlight";

export default defineConfig({
  site: "https://aeron-playground.github.io",
  base: "/gh-watch",
  trailingSlash: "always",
  // Downloaded at build time and served from our own site. The license forbids committing the files.
  fonts: [
    {
      name: "General Sans",
      cssVariable: "--font-sans",
      provider: fontProviders.fontshare(),
      weights: [400, 500, 600],
      styles: ["normal"],
      fallbacks: ["system-ui", "sans-serif"],
    },
  ],
  integrations: [
    starlight({
      title: "gh-watch",
    }),
  ],
});
