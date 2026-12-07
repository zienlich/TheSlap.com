import * as tf from "@tensorflow/tfjs";
import * as nsfwjs from "nsfwjs";
import sharp from "sharp";
import { spawn } from "node:child_process";

type Prediction = { className: string; probability: number };
type NsfwModel = Awaited<ReturnType<typeof nsfwjs.load>>;

const SAMPLE_FRAMES = 48;
const MAX_VIDEO_SECONDS = 10 * 60;
const MAX_FFMPEG_OUTPUT = 8 * 1024 * 1024;
const EXPLICIT_THRESHOLD = 0.30;
const SEXY_THRESHOLD = 0.40;
const MAX_QUEUED_SCANS = 8;
const MAX_SCAN_MS = 60_000;
const MAX_FRAME_SCAN_MS = 15_000;

let modelPromise: Promise<NsfwModel> | undefined;
let scanQueue = Promise.resolve();
let queuedScans = 0;
let scanCircuitOpen = false;

async function getModel(): Promise<NsfwModel> {
  if (!modelPromise) {
    modelPromise = (async () => {
      tf.enableProdMode();
      await tf.setBackend("cpu");
      await tf.ready();
      // NSFWJS ships its open-source model and weights with the installed package;
      // inference stays in this process and uploaded bytes are never forwarded.
      return nsfwjs.load();
    })().catch(error => {
      modelPromise = undefined;
      throw error;
    });
  }
  return modelPromise;
}

export function detectedNsfwCategory(predictions: Prediction[]): "Porn" | "Hentai" | "Sexy" | null {
  const scores = new Map(predictions.map(prediction => [prediction.className.toLowerCase(), prediction.probability]));
  if ((scores.get("porn") ?? 0) >= EXPLICIT_THRESHOLD) return "Porn";
  if ((scores.get("hentai") ?? 0) >= EXPLICIT_THRESHOLD) return "Hentai";
  if ((scores.get("sexy") ?? 0) >= SEXY_THRESHOLD) return "Sexy";
  return null;
}

export function isPornographic(predictions: Prediction[]): boolean {
  return detectedNsfwCategory(predictions) !== null;
}

async function classifyFrame(frame: Buffer): Promise<Prediction[]> {
  const model = await getModel();
  const { data, info } = await sharp(frame, { limitInputPixels: 40_000_000 })
    .rotate()
    .resize(224, 224, { fit: "contain", background: "#808080" })
    .toColourspace("srgb")
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  if (info.channels !== 3 || data.length !== info.width * info.height * 3) {
    throw new Error("Image decoder returned an unexpected pixel format");
  }
  const tensor = tf.tensor3d(new Uint8Array(data), [info.height, info.width, 3]);
  try {
    return await model.classify(tensor, 5) as Prediction[];
  } finally {
    tensor.dispose();
  }
}

function runBinary(command: string, args: string[], input: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ["pipe", "pipe", "pipe"] });
    const output: Buffer[] = [];
    const errors: Buffer[] = [];
    let outputBytes = 0;
    let errorBytes = 0;
    let settled = false;
    const timeout = setTimeout(() => child.kill("SIGKILL"), 30_000);
    const finish = (error?: Error, result?: Buffer) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      if (error) reject(error);
      else resolve(result ?? Buffer.alloc(0));
    };
    child.on("error", error => finish(error));
    child.stdout.on("data", (chunk: Buffer) => {
      outputBytes += chunk.length;
      if (outputBytes > MAX_FFMPEG_OUTPUT) {
        child.kill("SIGKILL");
        finish(new Error(`${command} output exceeded safety limit`));
        return;
      }
      output.push(chunk);
    });
    child.stderr.on("data", (chunk: Buffer) => {
      if (errorBytes < 32_000) {
        errors.push(chunk.subarray(0, 32_000 - errorBytes));
        errorBytes += chunk.length;
      }
    });
    child.on("close", code => {
      if (settled) return;
      if (code !== 0) {
        const detail = Buffer.concat(errors).toString("utf8").trim().slice(0, 300);
        finish(new Error(`${command} exited with code ${code}${detail ? `: ${detail}` : ""}`));
      } else finish(undefined, Buffer.concat(output));
    });
    child.stdin.on("error", () => undefined);
    child.stdin.end(input);
    timeout.unref();
  });
}

function splitJpegFrames(bytes: Buffer): Buffer[] {
  const frames: Buffer[] = [];
  let offset = 0;
  while (offset < bytes.length && frames.length < SAMPLE_FRAMES) {
    const start = bytes.indexOf(Buffer.from([0xff, 0xd8]), offset);
    if (start < 0) break;
    const end = bytes.indexOf(Buffer.from([0xff, 0xd9]), start + 2);
    if (end < 0) throw new Error("Video frame output is truncated");
    frames.push(bytes.subarray(start, end + 2));
    offset = end + 2;
  }
  return frames;
}

async function extractVideoFrames(bytes: Buffer): Promise<Buffer[]> {
  const durationOutput = await runBinary("ffprobe", [
    "-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", "-i", "pipe:0",
  ], bytes);
  const duration = Number(durationOutput.toString("utf8").trim());
  if (!Number.isFinite(duration) || duration <= 0 || duration > MAX_VIDEO_SECONDS) {
    throw new Error("Video duration is missing or exceeds the moderation limit");
  }
  const sampleRate = Math.min(2, SAMPLE_FRAMES / duration);
  const fps = `${sampleRate.toFixed(3)}`;
  const framesOutput = await runBinary("ffmpeg", [
    "-hide_banner", "-loglevel", "error", "-i", "pipe:0", "-vf",
    `fps=${fps},scale=224:224:force_original_aspect_ratio=decrease,pad=224:224:(ow-iw)/2:(oh-ih)/2`,
    "-frames:v", String(SAMPLE_FRAMES), "-an", "-sn", "-dn", "-f", "image2pipe", "-vcodec", "mjpeg", "-q:v", "5", "pipe:1",
  ], bytes);
  const frames = splitJpegFrames(framesOutput);
  if (!frames.length) throw new Error("No decodable video frames were produced");
  return frames;
}

async function extractAnimatedImageFrames(bytes: Buffer): Promise<Buffer[]> {
  const metadata = await sharp(bytes, { animated: true, limitInputPixels: 40_000_000 }).metadata();
  const totalPages = metadata.pages ?? 1;
  if (totalPages <= 1) return [bytes];
  const sampleCount = Math.min(totalPages, SAMPLE_FRAMES);
  const frames: Buffer[] = [];
  for (let sample = 0; sample < sampleCount; sample++) {
    const page = sampleCount === 1 ? 0 : Math.floor(sample * (totalPages - 1) / (sampleCount - 1));
    frames.push(await sharp(bytes, { page, limitInputPixels: 40_000_000 })
      .rotate().resize(224, 224, { fit: "contain", background: "#808080" })
      .flatten({ background: "#808080" }).jpeg({ quality: 70 }).toBuffer());
  }
  return frames;
}

async function withScanLock<T>(operation: () => Promise<T>): Promise<T> {
  if (scanCircuitOpen) throw new Error("Moderation temporarily disabled after a scan timeout");
  if (queuedScans >= MAX_QUEUED_SCANS) throw new Error("Moderation capacity is temporarily full");
  queuedScans++;
  let release!: () => void;
  const previous = scanQueue;
  scanQueue = new Promise<void>(resolve => { release = resolve; });
  await previous;
  queuedScans--;
  try {
    if (scanCircuitOpen) throw new Error("Moderation temporarily disabled after a scan timeout");
    return await operation();
  } catch (error) {
    if (error instanceof Error && error.message.includes("moderation deadline")) scanCircuitOpen = true;
    throw error;
  } finally {
    release();
  }
}

export type ModerationResult = { allowed: true } | { allowed: false; category: "Porn" | "Hentai" | "Sexy" };

export async function scanMedia(
  mimeType: string,
  bytes: Buffer,
  dependencies: {
    classify?: (frame: Buffer) => Promise<Prediction[]>;
    extractImageFrames?: (image: Buffer) => Promise<Buffer[]>;
    extractVideoFrames?: (video: Buffer) => Promise<Buffer[]>;
  } = {},
): Promise<ModerationResult> {
  return withScanLock(async () => {
    const classify = dependencies.classify ?? classifyFrame;
    const startedAt = Date.now();
    const frames = mimeType.startsWith("video/")
      ? await (dependencies.extractVideoFrames ?? extractVideoFrames)(bytes)
      : await (dependencies.extractImageFrames ?? extractAnimatedImageFrames)(bytes);
    if (!frames.length) throw new Error("No media frames were available for moderation");
    for (const frame of frames) {
      if (Date.now() - startedAt > MAX_SCAN_MS) throw new Error("Image moderation deadline exceeded");
      let timer: ReturnType<typeof setTimeout> | undefined;
      const predictions = await Promise.race([
        classify(frame),
        new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => reject(new Error("Image moderation deadline exceeded")), MAX_FRAME_SCAN_MS);
          timer.unref();
        }),
      ]).finally(() => { if (timer) clearTimeout(timer); });
      const category = detectedNsfwCategory(predictions);
      if (category) return { allowed: false, category };
    }
    return { allowed: true };
  });
}
