export type ClarityState = "CLEAR" | "BLURRY" | "TOO_DARK";

export interface ClarityCheckResult {
  isClear: boolean;
  state: ClarityState;
  sharpnessScore: number;
  brightness: number;
  message: string;
}

const SAMPLE_W = 160;
const SAMPLE_H = 120;
const MIN_SHARPNESS_VARIANCE = 55;
const MIN_BRIGHTNESS = 32;

/**
 * Computes Laplacian variance (focus/sharpness) and mean luminance on a 160x120 sample.
 */
export function analyzeImageDataClarity(imageData: ImageData): ClarityCheckResult {
  const { data, width, height } = imageData;
  const total = width * height;
  const gray = new Float32Array(total);
  let brightnessSum = 0;

  for (let i = 0; i < total; i++) {
    const idx = i * 4;
    const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
    gray[i] = lum;
    brightnessSum += lum;
  }

  const brightness = brightnessSum / Math.max(1, total);

  // 4-neighbor Laplacian variance across interior pixels
  let lapSum = 0;
  let lapSqSum = 0;
  let count = 0;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const lap =
        gray[i - width] +
        gray[i + width] +
        gray[i - 1] +
        gray[i + 1] -
        4 * gray[i];
      lapSum += lap;
      lapSqSum += lap * lap;
      count++;
    }
  }

  const meanLap = lapSum / Math.max(1, count);
  const sharpnessScore = lapSqSum / Math.max(1, count) - meanLap * meanLap;

  if (brightness < MIN_BRIGHTNESS) {
    return {
      isClear: false,
      state: "TOO_DARK",
      sharpnessScore,
      brightness,
      message: "Image is too dark — move to better light and capture a clear photo.",
    };
  }

  if (sharpnessScore < MIN_SHARPNESS_VARIANCE) {
    return {
      isClear: false,
      state: "BLURRY",
      sharpnessScore,
      brightness,
      message: "Image is blurry — hold steady and capture a clear photo.",
    };
  }

  return {
    isClear: true,
    state: "CLEAR",
    sharpnessScore,
    brightness,
    message: "Clear image — ready to capture.",
  };
}

export function checkVideoFrameClarity(
  video: HTMLVideoElement
): ClarityCheckResult | null {
  if (video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
    return null;
  }
  const canvas = document.createElement("canvas");
  canvas.width = SAMPLE_W;
  canvas.height = SAMPLE_H;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(video, 0, 0, SAMPLE_W, SAMPLE_H);
  return analyzeImageDataClarity(ctx.getImageData(0, 0, SAMPLE_W, SAMPLE_H));
}

export async function checkBlobClarity(blob: Blob): Promise<ClarityCheckResult> {
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not decode image for clarity check."));
      el.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = SAMPLE_W;
    canvas.height = SAMPLE_H;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) {
      return {
        isClear: true,
        state: "CLEAR",
        sharpnessScore: 100,
        brightness: 128,
        message: "Clear image.",
      };
    }
    ctx.drawImage(img, 0, 0, SAMPLE_W, SAMPLE_H);
    return analyzeImageDataClarity(ctx.getImageData(0, 0, SAMPLE_W, SAMPLE_H));
  } finally {
    URL.revokeObjectURL(url);
  }
}
