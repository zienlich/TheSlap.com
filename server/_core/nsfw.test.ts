import { describe, expect, it, vi } from "vitest";
import { detectedNsfwCategory, isPornographic, scanMedia } from "./nsfw";

const prediction = (className: string, probability: number) => [{ className, probability }];

describe("server-side NSFW moderation", () => {
  it("blocks explicit classes at a lower threshold and also blocks nude/suggestive Sexy classifications", () => {
    expect(detectedNsfwCategory(prediction("Porn", 0.30))).toBe("Porn");
    expect(detectedNsfwCategory(prediction("Hentai", 0.72))).toBe("Hentai");
    expect(detectedNsfwCategory(prediction("Porn", 0.299))).toBeNull();
    expect(detectedNsfwCategory(prediction("Sexy", 0.40))).toBe("Sexy");
    expect(isPornographic(prediction("Sexy", 0.99))).toBe(true);
  });

  it("allows a safe image and blocks an explicit image before the caller can store it", async () => {
    const safe = await scanMedia("image/jpeg", Buffer.from("safe"), {
      extractImageFrames: async image => [image],
      classify: async () => [...prediction("Neutral", 0.94), ...prediction("Porn", 0.01)],
    });
    const explicit = await scanMedia("image/png", Buffer.from("explicit"), {
      extractImageFrames: async image => [image],
      classify: async () => prediction("Porn", 0.91),
    });
    const nude = await scanMedia("image/webp", Buffer.from("nude"), {
      extractImageFrames: async image => [image],
      classify: async () => prediction("Sexy", 0.67),
    });

    expect(safe).toEqual({ allowed: true });
    expect(explicit).toEqual({ allowed: false, category: "Porn" });
    expect(nude).toEqual({ allowed: false, category: "Sexy" });
  });

  it("checks every sampled video frame and rejects if any frame is explicit", async () => {
    const frames = [Buffer.from("frame-1"), Buffer.from("frame-2"), Buffer.from("frame-3")];
    const classify = vi.fn(async (frame: Buffer) => frame.equals(frames[1])
      ? prediction("Hentai", 0.88)
      : prediction("Neutral", 0.95));
    const result = await scanMedia("video/mp4", Buffer.from("video"), {
      extractVideoFrames: async () => frames,
      classify,
    });

    expect(result).toEqual({ allowed: false, category: "Hentai" });
    expect(classify).toHaveBeenCalledTimes(2);
  });

  it("fails closed when classification or frame extraction fails", async () => {
    await expect(scanMedia("image/jpeg", Buffer.from("image"), {
      extractImageFrames: async image => [image],
      classify: async () => { throw new Error("classifier unavailable"); },
    })).rejects.toThrow("classifier unavailable");

    await expect(scanMedia("video/webm", Buffer.from("video"), {
      extractVideoFrames: async () => [],
      classify: async () => prediction("Neutral", 1),
    })).rejects.toThrow("No media frames");

    await expect(scanMedia("video/webm", Buffer.from("video"), {
      extractVideoFrames: async () => { throw new Error("ffmpeg unavailable"); },
      classify: async () => prediction("Neutral", 1),
    })).rejects.toThrow("ffmpeg unavailable");
  });
});
