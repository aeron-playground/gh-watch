import { defineConfig } from "astro/config";
import starlight from "@astrojs/starlight";

export default defineConfig({
  site: "https://aeron-playground.github.io",
  base: "/gh-watch",
  trailingSlash: "always",
  integrations: [
    starlight({
      title: "gh-watch",
    }),
  ],
});
