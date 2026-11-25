import { describe, expect, it } from "vitest";
import { imageFileFromClipboard } from "./clipboardImage";

function png(name = "clip.png"): File {
  return new File([Uint8Array.from([137, 80, 78, 71])], name, { type: "image/png" });
}

describe("imageFileFromClipboard", () => {
  it("returns an image file from the clipboard file list", () => {
    const file = png();
    expect(imageFileFromClipboard({ files: [file] })).toBe(file);
  });

  it("returns an image item when the file list is empty", () => {
    const file = png("item.png");
    const items = [
      { type: "text/plain", getAsFile: () => new File(["hi"], "note.txt", { type: "text/plain" }) },
      { type: "image/png", getAsFile: () => file },
    ];
    expect(imageFileFromClipboard({ files: [], items })).toBe(file);
  });

  it("returns null for text, a missing file, and a missing clipboard", () => {
    expect(imageFileFromClipboard(null)).toBeNull();
    expect(imageFileFromClipboard({ files: [new File(["hi"], "a.txt", { type: "text/plain" })] })).toBeNull();
    expect(imageFileFromClipboard({ items: [{ type: "image/png", getAsFile: () => null }] })).toBeNull();
  });
});
