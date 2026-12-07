import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { githubPagesBase, githubPagesPobHint, pobRequestUrl, publicAssetPath } from "./pagesBase";

describe("GitHub Pages deploy", () => {
  it("uses the repository name as the project site base only for the pages build", () => {
    expect(githubPagesBase({})).toBe("/");
    expect(githubPagesBase({ GITHUB_REPOSITORY: "RandomSE/LeagueRegex" })).toBe("/");
    expect(githubPagesBase({ GITHUB_PAGES: "true", GITHUB_REPOSITORY: "RandomSE/LeagueRegex" })).toBe(
      "/LeagueRegex/",
    );
    expect(githubPagesBase({ GITHUB_PAGES: "true", GITHUB_REPOSITORY: "RandomSE/RandomSE.github.io" })).toBe("/");
    expect(githubPagesBase({ GITHUB_PAGES: "true" })).toBe("/");
  });

  it("prefixes public assets with the vite base and keeps the site root unchanged", () => {
    expect(publicAssetPath("tessdata", "/")).toBe("/tessdata");
    expect(publicAssetPath("/tesseract/worker.min.js", "/")).toBe("/tesseract/worker.min.js");
    expect(publicAssetPath("tesseract/worker.min.js", "/LeagueRegex/")).toBe(
      "/LeagueRegex/tesseract/worker.min.js",
    );
    expect(publicAssetPath("tesseract", "/LeagueRegex")).toBe("/LeagueRegex/tesseract");
  });

  it("deploys dist after tests when a pull request merges to main", () => {
    const text = readFileSync(".github/workflows/pages.yml", "utf8");
    expect(text).toMatch(/branches:\s*\n\s*-\s*main|branches:\s*\[\s*["']?main["']?\s*\]/);
    expect(text).not.toMatch(/^pull_request:/m);
    expect(text).toContain("npm test");
    expect(text).toContain("npm run build");
    expect(text).toContain('node-version: "22"');
    expect(text).toContain('GITHUB_PAGES: "true"');
    expect(text).toContain("actions/upload-pages-artifact@v3");
    expect(text).toContain("actions/deploy-pages@v4");
    expect(text).toMatch(/path:\s*dist/);
    expect(text).toContain("pages: write");
    expect(text).toContain("id-token: write");
    expect(text).toMatch(/needs:\s*build/);
  });

  it("tells a GitHub Pages visitor to paste the build code", () => {
    expect(githubPagesPobHint("randomse.github.io")).toMatch(/paste/i);
    expect(githubPagesPobHint("localhost")).toBeNull();
    expect(githubPagesPobHint("leagueregex.pages.dev")).toBeNull();
    expect(githubPagesPobHint("randomse.github.io", "https://pob.example.workers.dev")).toBeNull();
  });

  it("calls the configured pob proxy and keeps the local path otherwise", () => {
    expect(pobRequestUrl(undefined, "id=abc")).toBe("/api/pob?id=abc");
    expect(pobRequestUrl("https://pob.example.workers.dev/", "id=abc")).toBe(
      "https://pob.example.workers.dev/api/pob?id=abc",
    );
  });

  it("resolves local OCR files under the pages base", () => {
    const ocr = readFileSync("src/ocr.ts", "utf8");
    const workerDefaults = readFileSync("src/tesseractBrowserOptions.cjs", "utf8");
    expect(ocr).toContain("publicAssetPath(");
    expect(ocr).not.toContain('"/tesseract/worker.min.js"');
    expect(ocr).not.toContain('"/tessdata"');
    expect(workerDefaults).toContain("__PAGES_BASE__");
    expect(workerDefaults).not.toContain('workerPath: "/tesseract/worker.min.js"');
  });
});
