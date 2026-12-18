import { fileURLToPath } from "node:url";
import { defineCollection } from "astro:content";
import { z } from "astro/zod";
import { docsLoader } from "@astrojs/starlight/loaders";
import { docsSchema } from "@astrojs/starlight/schema";
import { loadChangelogs } from "./lib/changelog.ts";

export const collections = {
  docs: defineCollection({ loader: docsLoader(), schema: docsSchema() }),
  changelog: defineCollection({
    loader: {
      name: "changelog",
      async load({ config, store, parseData, renderMarkdown }) {
        store.clear();
        for (const { markdown, ...section } of loadChangelogs(fileURLToPath(new URL("../../", config.root)))) {
          const data = await parseData({ id: section.pkg, data: section });
          // Version headings go one level down, because the app's name is the heading above them.
          const rendered = markdown === null ? undefined : await renderMarkdown(markdown.replace(/^##/gm, "###"));
          store.set({ id: section.pkg, data, rendered });
        }
      },
    },
    schema: z.object({ name: z.string(), pkg: z.string(), version: z.string(), releasesUrl: z.url() }),
  }),
};
