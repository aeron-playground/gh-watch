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
  // Every lesson loads the simulator, the app and the example project, and one file is smaller than three.
  vite: { build: { rolldownOptions: { output: { codeSplitting: { groups: [
    { name: "preload-helper", test: /vite\/preload-helper/, priority: 1 }, // every page uses it, so it stays alone
    { name: "start", test: /git-sim\/dist\/start\.mjs$|learn\/(app|lessons\/lumen)\.ts$/ }, // with all they import
  ] } } } } },
  integrations: [
    starlight({
      title: "gh-watch",
      description: "New pull requests, merges and issues for the GitHub repos and people you watch.",
      customCss: ["./src/styles/tokens.css", "./src/styles/starlight.css"],
      components: {
        Head: "./src/components/starlight/Head.astro",
        SiteTitle: "./src/components/starlight/SiteTitle.astro",
      },
      social: [{ icon: "github", label: "GitHub", href: "https://github.com/aeron-playground/gh-watch" }],
      editLink: { baseUrl: "https://github.com/aeron-playground/gh-watch/edit/main/apps/docs/" },
      sidebar: [
        { label: "Getting started", items: ["guide", "guide/install", "guide/first-targets", "guide/reading-the-panel"] },
        {
          label: "Using it",
          items: ["guide/what-you-can-watch", "guide/time-windows", "guide/new-items", "guide/refresh", "guide/login"],
        },
        "guide/contributing",
        { label: "More", items: ["guide/gentle", "guide/terminal", "guide/good-to-know"] },
      ],
    }),
  ],
});
