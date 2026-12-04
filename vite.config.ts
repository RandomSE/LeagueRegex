import type { ServerResponse } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";
import { pobRawUrl } from "./src/domain/pobBuild.ts";
import { githubPagesBase } from "./src/pagesBase.ts";

const root = path.dirname(fileURLToPath(import.meta.url));
const pagesBase = githubPagesBase(process.env);

function localOcrPaths(): Plugin {
  return {
    name: "local-ocr-paths",
    enforce: "pre",
    transform(code, id) {
      const normalized = id.replaceAll("\\", "/");
      if (!normalized.includes("/tesseract.js/") || !code.includes("jsdelivr")) return null;
      return {
        code: code.replaceAll("jsdelivr", "cdnField"),
        map: null,
      };
    },
    generateBundle(_options, bundle) {
      for (const item of Object.values(bundle)) {
        if (item.type === "chunk" && item.code.includes("jsdelivr")) {
          item.code = item.code.replaceAll("jsdelivr", "cdnField");
        }
        if (item.type === "asset" && typeof item.source === "string" && item.source.includes("jsdelivr")) {
          item.source = item.source.replaceAll("jsdelivr", "cdnField");
        }
      }
    },
  };
}

function pobProxy(): Plugin {
  return {
    name: "pob-proxy",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const raw = req.url ?? "";
        if (req.method !== "GET" || !raw.startsWith("/api/pob")) {
          next();
          return;
        }
        void forwardPob(raw, res);
      });
    },
  };
}

async function forwardPob(rawUrl: string, res: ServerResponse) {
  try {
    const params = new URL(rawUrl, "http://localhost").searchParams;
    const target = pobRawUrl(params.get("id") ?? "", params.get("user"));
    if (!target) {
      res.statusCode = 400;
      res.setHeader("content-type", "text/plain; charset=utf-8");
      res.end("Bad link.");
      return;
    }
    const response = await fetch(target, {
      headers: { "User-Agent": "LeagueRegex/1.0 (local)" },
    });
    res.statusCode = response.status;
    res.setHeader("content-type", "text/plain; charset=utf-8");
    res.end(await response.text());
  } catch {
    res.statusCode = 502;
    res.setHeader("content-type", "text/plain; charset=utf-8");
    res.end("Fetch failed.");
  }
}

export default defineConfig({
  base: pagesBase,
  define: {
    __PAGES_BASE__: JSON.stringify(pagesBase),
  },
  plugins: [localOcrPaths(), pobProxy()],
  resolve: {
    alias: [
      {
        find: /[/\\]tesseract\.js[/\\]src[/\\]worker[/\\]browser[/\\]defaultOptions\.js$/,
        replacement: path.join(root, "src", "tesseractBrowserOptions.cjs"),
      },
    ],
  },
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
  },
});
