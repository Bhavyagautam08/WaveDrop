import { HEIGHT, WIDTH } from "./audio/protocol";
import type { Frame } from "./audio/session";

export async function openImage(file?: File): Promise<Frame> {
  if (
    file &&
    (!/^image\/(jpeg|png|webp|avif)$/.test(file.type) ||
      file.size > 20 * 1024 * 1024)
  )
    throw new Error("Choose a JPEG, PNG, AVIF or WebP image under 20 MB.");
  const image = new Image();
  const url = file ? URL.createObjectURL(file) : "/alpine.svg";
  try {
    image.src = url;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    const context = canvas.getContext("2d")!;
    context.imageSmoothingQuality = "high";
    context.fillStyle = "#10162a";
    context.fillRect(0, 0, WIDTH, HEIGHT);
    const k = Math.min(WIDTH / image.width, HEIGHT / image.height);
    const w = image.width * k,
      h = image.height * k;
    context.drawImage(image, (WIDTH - w) / 2, (HEIGHT - h) / 2, w, h);
    return {
      pixels: context.getImageData(0, 0, WIDTH, HEIGHT).data,
      url,
      name: file?.name ?? "Alpine lake",
    };
  } catch {
    if (file) URL.revokeObjectURL(url);
    throw new Error("Could not read the image. Try a different photo.");
  }
}
export function saveFile(url: string, name: string) {
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  if (url.startsWith("blob:"))
    setTimeout(() => URL.revokeObjectURL(url), 10000);
}
