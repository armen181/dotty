import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { defineConfig, type Plugin } from "vitest/config";

function listVoiceFiles(dir = "public/voice"): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  const walk = (d: string) => {
    for (const name of readdirSync(d)) {
      const full = join(d, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (name.endsWith(".mp3")) out.push(full.replace(/^public\//, "").replace(/\\/g, "/"));
    }
  };
  walk(dir);
  return out;
}

function voiceFilesPlugin(): Plugin {
  const id = "virtual:voice-files";
  const resolved = "\0" + id;
  return {
    name: "dotty-voice-files",
    resolveId(source) {
      if (source === id) return resolved;
    },
    load(source) {
      if (source === resolved) return `export default ${JSON.stringify(listVoiceFiles())};`;
    },
  };
}

export default defineConfig({
  plugins: [
    react(),
    voiceFilesPlugin(),
    VitePWA({
      registerType: "prompt",
      injectRegister: null,
      manifest: {
        name: "Dotty",
        short_name: "Dotty",
        start_url: "/",
        display: "fullscreen",
        orientation: "any",
        background_color: "#4FC3F7",
        theme_color: "#4FC3F7",
        icons: [
          { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,woff2,svg,json}"],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        runtimeCaching: [
          {
            urlPattern: /\/voice\/.*\.mp3$/,
            handler: "CacheFirst",
            options: {
              cacheName: "dotty-voice",
              rangeRequests: true,
              cacheableResponse: { statuses: [200] },
              expiration: { maxEntries: 200 },
            },
          },
        ],
      },
    }),
  ],
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
  },
});
