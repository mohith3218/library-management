import { beforeEach, describe, expect, it, vi } from "vitest";

const transport = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock("axios", () => ({ default: { create: () => transport } }));

beforeEach(() => {
  vi.resetModules();
  vi.resetAllMocks();
});

describe("JWT response validation", () => {
  it("rejects a login response without a valid access token", async () => {
    transport.post.mockResolvedValue({ data: "<html>Unexpected server response</html>" });
    const { jwtAuth } = await import("@/integrations/jwt-auth");
    await expect(jwtAuth.login("synthetic@example.test", "synthetic password")).rejects.toThrow(
      "The authentication API did not return an access token.",
    );
  });

  it("keeps protected requests from using an invalid refreshed token", async () => {
    transport.post.mockResolvedValue({ data: { token: null } });
    const { jwtAuth } = await import("@/integrations/jwt-auth");
    await expect(jwtAuth.me()).rejects.toThrow("The authentication API did not return an access token.");
    expect(transport.get).not.toHaveBeenCalled();
  });
});
