/**
 * Shrinks a chosen image in the browser before upload.
 *
 * A phone photo is often 4–8 MB; re-encoding it as a JPEG no larger than
 * 1280px on its longest side brings it to roughly 100–300 KB. That keeps
 * uploads fast on mobile data and keeps the database small on a free plan.
 */

const MAX_DIMENSION = 1280;
const QUALITY = 0.82;
const MAX_INPUT_BYTES = 15 * 1024 * 1024;

export async function resizeImageFile(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Please choose an image file (JPEG, PNG or WebP)");
  }
  if (file.size > MAX_INPUT_BYTES) {
    throw new Error(
      "That image is larger than 15 MB — please choose a smaller one",
    );
  }

  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () =>
        reject(
          new Error("This image format can't be read here — try a JPEG or PNG"),
        );
      img.src = url;
    });

    const scale = Math.min(
      1,
      MAX_DIMENSION / Math.max(image.naturalWidth, image.naturalHeight),
    );
    const width = Math.max(1, Math.round(image.naturalWidth * scale));
    const height = Math.max(1, Math.round(image.naturalHeight * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Your browser could not process the image");

    // JPEG has no transparency; paint white so transparent PNGs don't turn black.
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
    context.drawImage(image, 0, 0, width, height);

    return canvas.toDataURL("image/jpeg", QUALITY);
  } finally {
    URL.revokeObjectURL(url);
  }
}
