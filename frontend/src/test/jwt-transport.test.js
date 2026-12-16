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
    await expect(jwtAuth.me()).rejects.toThrow(
      "The authentication API did not return an access token.",
    );
    expect(transport.get).not.toHaveBeenCalled();
  });

  it("refreshes a session when a protected image request returns a JSON error as a Blob", async () => {
    const { authenticated } = await import("@/integrations/jwt-auth");
    transport.post
      .mockResolvedValueOnce({ data: { token: "header.old.signature" } })
      .mockResolvedValueOnce({ data: { token: "header.new.signature" } });
    const details = Object.assign(new Blob(), {
      text: async () => JSON.stringify({ code: "AUTH_REQUIRED" }),
    });
    transport.get
      .mockRejectedValueOnce({ response: { status: 401, data: details } })
      .mockResolvedValueOnce({ data: new Blob() });
    await expect(
      authenticated((api, headers) => api.get("/cover", { headers })),
    ).resolves.toBeInstanceOf(Blob);
    expect(transport.get).toHaveBeenLastCalledWith("/cover", {
      headers: { Authorization: "Bearer header.new.signature" },
    });
  });
});
