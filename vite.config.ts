import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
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

/** Some hosts, such as GitHub Pages, ignore public/_headers. This puts the same content rules into the page itself. */
function contentRulesPlugin(): Plugin {
  return {
    name: "dotty-content-rules",
    apply: "build",
    transformIndexHtml() {
      const policy = readFileSync("public/_headers", "utf8").match(/Content-Security-Policy: (.*)/)?.[1];
      if (!policy) throw new Error("no Content-Security-Policy in public/_headers");
      const content = policy.replace(/;\s*frame-ancestors [^;]*/, ""); // only allowed in a real header
      return [{ tag: "meta", attrs: { "http-equiv": "Content-Security-Policy", content }, injectTo: "head-prepend" }];
    },
  };
}

export default defineConfig({
  base: "./", // relative, so one build works at the root of an address and below it (name.github.io/dotty/)
  build: {
    // Fonts stay files: the security rules allow fonts from the app itself, not fonts written inline as data.
    assetsInlineLimit: (file: string) => (file.endsWith(".woff2") ? false : undefined),
  },
  plugins: [
    react(),
    voiceFilesPlugin(),
    contentRulesPlugin(),
    VitePWA({
      registerType: "prompt",
      injectRegister: null,
      manifest: {
        name: "Dotty",
        short_name: "Dotty",
        start_url: "./",
        scope: "./",
        display: "fullscreen",
        orientation: "any",
        background_color: "#4FC3F7",
        theme_color: "#4FC3F7",
        icons: [
          { src: "icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png" },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,woff2,svg,json}"],
        // Offline the app needs only the letters of its four languages. Other font files stay online-only.
        globIgnores: [
          // latin-ext stays: names like Łukasz or Şule. Russian needs no cyrillic-ext.
          "**/*-{vietnamese,greek,greek-ext,math,hebrew,cyrillic-ext}-*.woff2",
          // Latin text never reaches the Armenian fonts: every font stack has a Latin font before them.
          "**/noto-{sans,serif}-armenian-latin-*.woff2",
        ],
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
