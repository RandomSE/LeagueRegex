import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("offline app shell", () => {
  it("ships a manifest whose scope follows the pages base", () => {
    const manifest = JSON.parse(readFileSync("public/manifest.webmanifest", "utf8")) as {
      start_url: string;
      scope: string;
      icons: { src: string; sizes: string }[];
    };
    expect(manifest.start_url).toBe("./");
    expect(manifest.scope).toBe("./");
    expect(manifest.icons.map((icon) => icon.sizes)).toEqual(["192x192", "512x512"]);
    const html = readFileSync("index.html", "utf8");
    expect(html).toContain("%BASE_URL%manifest.webmanifest");
  });

  it("registers the service worker only for the production build", () => {
    const main = readFileSync("src/main.tsx", "utf8");
    const worker = readFileSync("public/sw.js", "utf8");
    expect(main).toContain("import.meta.env.PROD");
    expect(main).toContain("serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`)");
    expect(worker).toContain("leagueregex-v1");
    expect(worker).toContain('cache.match("./index.html")');
  });
});