import { describe, expect, it } from "vitest";
import { DEMO_BOTS, DEMO_BOT_LOGIN_METHOD } from "./demo-bots";

describe("demo bot accounts", () => {
  it("defines ten distinct bot profiles with explicit demo topics and managed avatars", () => {
    expect(DEMO_BOTS).toHaveLength(10);
    expect(new Set(DEMO_BOTS.map(bot => bot.username)).size).toBe(10);
    expect(DEMO_BOTS.every(bot => bot.username.startsWith("bot_") && bot.topic.length > 10 && bot.avatarUrl.startsWith("/manus-storage/async-images/"))).toBe(true);
    expect(DEMO_BOT_LOGIN_METHOD).toBe("demo_bot");
  });
});
