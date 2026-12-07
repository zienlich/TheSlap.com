import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { DEMO_BOTS } from "./demo-bots";
import { extractHeartbeatToken, getScheduledBotSlot, selectBotLikerIds, verifyHeartbeatToken } from "./bot-scheduled-posts";

const secret = "test-only-heartbeat-secret";
const projectId = "test-project";

function signedToken(claims: Record<string, unknown>, algorithm = "HS256", signingSecret = secret): string {
  const header = Buffer.from(JSON.stringify({ alg: algorithm, typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
  const signature = createHmac("sha256", signingSecret).update(`${header}.${payload}`).digest("base64url");
  return `${header}.${payload}.${signature}`;
}

describe("scheduled bot publications", () => {
  it("assigns ten different five-minute offsets in each hour", () => {
    const slots = DEMO_BOTS.map((_, index) => getScheduledBotSlot(new Date(Date.UTC(2026, 10, 27, 8, index * 5))));
    expect(slots.map(slot => slot?.botIndex)).toEqual(Array.from({ length: 10 }, (_, index) => index));
    expect(new Set(slots.map(slot => slot?.slotKey)).size).toBe(10);
    expect(getScheduledBotSlot(new Date("2026-11-27T08:50:00.000Z"))).toBeNull();
    expect(getScheduledBotSlot(new Date("2026-11-27T08:55:00.000Z"))).toBeNull();
  });

  it("extracts and validates only a correctly signed project cron identity", () => {
    const token = signedToken({ appId: projectId, openId: "cron_schedule", exp: 2_000_000_000 });
    expect(extractHeartbeatToken(`theme=dark; app_session_id=${token}`)).toBe(token);
    expect(verifyHeartbeatToken(token, secret, projectId, 1_900_000_000)).toBe(true);
    expect(verifyHeartbeatToken(token, secret, "another-project", 1_900_000_000)).toBe(false);
    expect(verifyHeartbeatToken(signedToken({ appId: projectId, openId: "person_1", exp: 2_000_000_000 }), secret, projectId, 1_900_000_000)).toBe(false);
    expect(verifyHeartbeatToken(signedToken({ appId: projectId, openId: "cron_schedule", exp: 1_800_000_000 }), secret, projectId, 1_900_000_000)).toBe(false);
    expect(verifyHeartbeatToken(signedToken({ appId: projectId, openId: "cron_schedule", exp: 2_000_000_000 }, "none"), secret, projectId, 1_900_000_000)).toBe(false);
    expect(verifyHeartbeatToken(`${token.slice(0, -1)}x`, secret, projectId, 1_900_000_000)).toBe(false);
    expect(extractHeartbeatToken("other=value")).toBeNull();
  });

  it("selects a random nonempty subset of other bots without duplicates or self-likes", () => {
    for (let attempt = 0; attempt < 30; attempt++) {
      const selected = selectBotLikerIds([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 4);
      expect(selected.length).toBeGreaterThanOrEqual(1);
      expect(selected.length).toBeLessThanOrEqual(9);
      expect(new Set(selected).size).toBe(selected.length);
      expect(selected).not.toContain(4);
    }
    expect(selectBotLikerIds([7], 7)).toEqual([]);
  });
});
