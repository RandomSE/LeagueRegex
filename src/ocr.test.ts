import { existsSync, readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ocrWorkerOptions } from "./ocr";

describe("local OCR assets", () => {
  it("keeps english traineddata and worker paths on this origin", () => {
    const trainedData = "public/tessdata/eng.traineddata";
    expect(existsSync(trainedData)).toBe(true);
    expect(statSync(trainedData).size).toBeGreaterThan(1000);
    expect(existsSync("public/tesseract/worker.min.js")).toBe(true);
    expect(existsSync("public/tesseract/tesseract-core-simd-lstm.wasm.js")).toBe(true);
    expect(JSON.stringify(ocrWorkerOptions).toLowerCase()).not.toContain("jsdelivr");
    expect(ocrWorkerOptions.langPath).toBe("/tessdata");
    expect(ocrWorkerOptions.workerPath).toBe("/tesseract/worker.min.js");
    expect(ocrWorkerOptions.corePath).toBe("/tesseract");
    expect(ocrWorkerOptions.gzip).toBe(false);
    const appSource = readFileSync("src/App.tsx", "utf8");
    expect(appSource.toLowerCase()).not.toContain("jsdelivr");
  });
});
