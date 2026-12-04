import { publicAssetPath } from "./pagesBase";

export const ocrWorkerOptions = {
  workerPath: publicAssetPath("tesseract/worker.min.js"),
  corePath: publicAssetPath("tesseract"),
  langPath: publicAssetPath("tessdata"),
  gzip: false,
};

export async function recognizeImageText(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width * 2;
  canvas.height = bitmap.height * 2;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("CanvasUnavailable");
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  const data = pixels.data;
  for (let index = 0; index < data.length; index += 4) {
    const gray = (data[index] ?? 0) * 0.299 + (data[index + 1] ?? 0) * 0.587 + (data[index + 2] ?? 0) * 0.114;
    data[index] = gray;
    data[index + 1] = gray;
    data[index + 2] = gray;
  }
  context.putImageData(pixels, 0, 0);
  bitmap.close();

  const tesseract = await import("tesseract.js");
  const worker = await tesseract.createWorker("eng", 1, {
    workerPath: ocrWorkerOptions.workerPath,
    corePath: ocrWorkerOptions.corePath,
    langPath: ocrWorkerOptions.langPath,
    gzip: ocrWorkerOptions.gzip,
  } as Parameters<typeof tesseract.createWorker>[2]);
  try {
    const result = await worker.recognize(canvas);
    return result.data.text;
  } finally {
    await worker.terminate();
  }
}
