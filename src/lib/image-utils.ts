const MAX_RAW_FILE_BYTES = 20 * 1024 * 1024;
const MAX_DIMENSION = 1600;
const TARGET_BASE64_LENGTH = 2_400_000;
const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

export interface PreparedImage {
  base64: string;
  mimeType: "image/jpeg";
  width: number;
  height: number;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not decode that image file."));
    img.src = src;
  });
}

export async function prepareImageForOcr(file: File): Promise<PreparedImage> {
  if (!ALLOWED_MIME_TYPES.has(file.type)) {
    throw new Error("Unsupported image format. Please use PNG, JPEG, WebP, or GIF.");
  }

  if (file.size > MAX_RAW_FILE_BYTES) {
    throw new Error("Image is too large (max 20 MB before compression).");
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImage(objectUrl);
    const scale = Math.min(1, MAX_DIMENSION / Math.max(img.naturalWidth, img.naturalHeight, 1));
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Could not prepare image in this browser.");
    }

    // Fill white behind transparent PNG screenshots for cleaner OCR contrast.
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    let dataUrl = canvas.toDataURL("image/jpeg", 0.85);
    let base64 = dataUrl.split(",")[1] ?? "";

    if (base64.length > TARGET_BASE64_LENGTH) {
      dataUrl = canvas.toDataURL("image/jpeg", 0.65);
      base64 = dataUrl.split(",")[1] ?? "";
    }

    if (!base64 || base64.length > 3_400_000) {
      throw new Error("Image is still too large after compression. Try cropping it smaller.");
    }

    return {
      base64,
      mimeType: "image/jpeg",
      width,
      height,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
