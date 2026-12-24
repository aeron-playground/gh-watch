import { defineConfig, fontProviders } from "astro/config";
import starlight from "@astrojs/starlight";
import { BOOK } from "./src/learn/book.ts";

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
    // Only the letters we use, and no joined signs, so "--" looks like two.
    {
      name: "JetBrains Mono",
      cssVariable: "--font-mono",
      provider: fontProviders.local(),
      fallbacks: ["ui-monospace", "monospace"],
      options: { variants: [["regular", 400], ["bold", 700]].map(([name, weight]) => ({ weight, style: "normal", src: [`./src/fonts/jetbrains-mono-${name}.woff2`] })) },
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
      customCss: ["./src/styles/starlight.css"],
      components: {
        Head: "./src/components/starlight/Head.astro",
        Footer: "./src/components/starlight/Footer.astro", // the way from a page of the book to its lesson
        Header: "./src/components/starlight/Header.astro",
        ThemeProvider: "./src/components/starlight/ThemeProvider.astro",
        ThemeSelect: "./src/components/starlight/ThemeSelect.astro",
      },
      expressiveCode: { styleOverrides: {
        borderColor: "var(--line)", borderWidth: "2px", codeBackground: "var(--deep)",
        frames: { editorBackground: "var(--deep)", terminalBackground: "var(--deep)", frameBoxShadowCssValue: "none" },
      } },
      social: [{ icon: "github", label: "GitHub", href: "https://github.com/aeron-playground/gh-watch" }],
      editLink: { baseUrl: "https://github.com/aeron-playground/gh-watch/edit/main/apps/docs/" },
      routeMiddleware: "./src/lib/menus.ts", // shows the guide or the book, and always the last group
      sidebar: [
        { label: "Guide", items: [
          { label: "Getting started", items: ["guide", "guide/install", "guide/first-targets", "guide/reading-the-panel"] },
          {
            label: "Using it",
            items: ["guide/what-you-can-watch", "guide/time-windows", "guide/new-items", "guide/refresh", "guide/login"],
          },
          "guide/contributing",
          { label: "Beyond the panel", items: ["guide/terminal", "guide/scripts"] },
          { label: "Help", items: ["guide/trouble", "guide/messages", "guide/gentle", "guide/good-to-know"] },
        ] },
        { label: "Git book", items: BOOK.map(({ title, pages }) => ({ label: title, items: pages.map((p) => `learn/git${p.slug && "/" + p.slug}`) })) },
        { label: "Also here", items: [
          { label: "Git lessons", link: "/learn/" },
          { label: "Git playground", link: "/learn/playground/" },
          { label: "Git book", link: "/learn/git/" },
          { label: "gh-watch guide", link: "/guide/" },
        ] },
      ],
    }),
  ],
});
