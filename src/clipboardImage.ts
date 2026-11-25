export type ClipboardFileItem = {
  type: string;
  getAsFile?: () => File | null;
};

export type ClipboardImageData = {
  files?: ArrayLike<File> | null;
  items?: ArrayLike<ClipboardFileItem> | null;
};

function isImageFile(file: File): boolean {
  return file.type.startsWith("image/");
}

export function imageFileFromClipboard(data: ClipboardImageData | null): File | null {
  if (data === null) return null;
  if (data.files) {
    for (const file of Array.from(data.files)) {
      if (isImageFile(file)) return file;
    }
  }
  if (!data.items) return null;
  for (const item of Array.from(data.items)) {
    if (!item.type.startsWith("image/")) continue;
    const file = item.getAsFile?.() ?? null;
    if (file !== null && isImageFile(file)) return file;
  }
  return null;
}
