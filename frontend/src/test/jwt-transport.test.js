import { beforeEach, describe, expect, it, vi } from "vitest";

const transport = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock("axios", () => ({ default: { create: () => transport } }));

beforeEach(() => {
  vi.resetModules();
  vi.resetAllMocks();
});

describe("JWT response validation", () => {
  it("rejects an HTML registration response from a static frontend fallback", async () => {
    transport.post.mockResolvedValue({ status: 200, data: "<html>LibFlow 360</html>" });
    const { jwtAuth } = await import("@/integrations/jwt-auth");
    await expect(jwtAuth.register({})).rejects.toMatchObject({ code: "UNEXPECTED_API_RESPONSE" });
    expect(transport.post).toHaveBeenCalledOnce();
  });

  it("accepts the Express registration acknowledgement", async () => {
    transport.post.mockResolvedValue({ status: 202, data: { accepted: true } });
    const { jwtAuth } = await import("@/integrations/jwt-auth");
    await expect(jwtAuth.register({})).resolves.toEqual({ emailVerificationRequired: true });
  });
  it("reads password-only acknowledgements and public authentication options", async () => {
    transport.post.mockResolvedValue({
      status: 202,
      data: { accepted: true, emailVerificationRequired: false },
    });
    transport.get.mockResolvedValue({
      data: { emailVerificationRequired: false, emailRecoveryAvailable: false },
    });
    const { jwtAuth } = await import("@/integrations/jwt-auth");
    await expect(jwtAuth.register({})).resolves.toEqual({ emailVerificationRequired: false });
    await expect(jwtAuth.options()).resolves.toEqual({
      emailVerificationRequired: false,
      emailRecoveryAvailable: false,
    });
  });

  it("rejects an academic response without lists and accepts a genuine empty response", async () => {
    const empty = { categories: [], branches: [], years: [] };
    transport.get
      .mockResolvedValueOnce({ data: "<html>LibFlow 360</html>" })
      .mockResolvedValueOnce({ data: empty });
    const { jwtAuth } = await import("@/integrations/jwt-auth");
    await expect(jwtAuth.academics()).rejects.toMatchObject({ code: "UNEXPECTED_API_RESPONSE" });
    await expect(jwtAuth.academics()).resolves.toEqual(empty);
  });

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
