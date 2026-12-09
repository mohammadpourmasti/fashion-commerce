import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AuthorizationError } from "@/shared/kernel/authorization";

// The upload route's answers and its order of work (ADR-043), with the session, the catalog and the
// storage replaced by fakes. The real flow is covered by the admin browser test.

const state = vi.hoisted(() => ({
  change: { status: "ok", context: {}, cookie: null } as { status: string; context?: object; cookie: null },
  register: vi.fn(),
  put: vi.fn(),
}));

vi.mock("next/headers", () => ({ cookies: async () => ({ set: () => undefined }) }));
vi.mock("@/app/(admin)/[locale]/admin/_lib/request", () => ({ requestFacts: async () => ({}), logUnavailable: () => undefined, siteUrl: new URL("http://localhost") }));
vi.mock("@/modules/identity", () => ({ getIdentity: () => ({ cookiePolicy: { name: "session" } }) }));
vi.mock("@/composition/staff-session", () => ({ authorizeStaffChange: async () => state.change }));
vi.mock("@/composition/catalog", () => ({ getCatalog: () => ({ media: { registerAsset: state.register } }) }));
vi.mock("@/composition/store", () => ({ getStorage: () => ({ put: state.put, get: async () => null }) }));

import { POST } from "./route";

const picture = () => sharp({ create: { width: 300, height: 200, channels: 3, background: "#6b252d" } }).jpeg().toBuffer();
async function send(file: Uint8Array | null, headers: Record<string, string> = {}) {
  const body = new FormData();
  if (file) body.set("file", new File([file as BlobPart], "coat.jpg", { type: "image/jpeg" }));
  const probe = new Request("http://localhost/api/admin/media", { method: "POST", body });
  const bytes = Buffer.from(await probe.clone().arrayBuffer());
  const merged = new Headers({ "content-type": probe.headers.get("content-type") ?? "", "content-length": String(bytes.byteLength), ...headers });
  return POST(new Request("http://localhost/api/admin/media", { method: "POST", body: bytes, headers: merged }));
}

beforeEach(() => {
  state.change = { status: "ok", context: {}, cookie: null };
  state.register.mockReset().mockResolvedValue({ ok: true, value: { assetId: "asset-1" } });
  state.put.mockReset().mockResolvedValue(undefined);
});

describe("POST /api/admin/media", () => {
  it("stores the large and the small picture and answers with the asset", async () => {
    const response = await send(await picture());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ assetId: "asset-1", reused: false });
    expect(state.put).toHaveBeenCalledTimes(2);
    expect(String(state.put.mock.calls[0]?.[0])).toMatch(/-480\.webp$/); // small one first, so a reader never finds a large file without it
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("refuses a signed-out caller and a cross-site request, and writes nothing", async () => {
    state.change = { status: "signed_out", cookie: null };
    expect((await send(await picture())).status).toBe(401);
    state.change = { status: "refused", cookie: null };
    const refused = await send(await picture());
    expect(refused.status).toBe(403);
    expect(await refused.json()).toEqual({ code: "refused" });
    expect(state.register).not.toHaveBeenCalled();
    expect(state.put).not.toHaveBeenCalled();
  });

  it("writes nothing for someone who may not manage media", async () => {
    state.register.mockRejectedValue(new AuthorizationError("forbidden", "catalog:media.manage", { type: "global" }));
    const response = await send(await picture());
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ code: "denied" });
    expect(state.put).not.toHaveBeenCalled();
  });

  it("refuses a request that is too large, or whose size is not stated, before reading it", async () => {
    expect((await send(await picture(), { "content-length": String(20 * 1024 * 1024) })).status).toBe(413);
    expect((await send(await picture(), { "content-length": "abc" })).status).toBe(411);
    expect(state.register).not.toHaveBeenCalled();
  });

  it("refuses a missing, empty or non-picture file", async () => {
    expect((await send(null)).status).toBe(400);
    expect((await send(new Uint8Array())).status).toBe(400);
    const text = await send(new TextEncoder().encode("this is not a picture"));
    expect(text.status).toBe(415);
    expect(await text.json()).toEqual({ code: "not_an_image" });
    expect(state.register).not.toHaveBeenCalled();
  });

  it("uses the existing asset when the same picture was uploaded before, and stores the files again if they went missing", async () => {
    state.register.mockResolvedValue({ ok: false, issues: [{ code: "asset_hash_taken", path: "sha256", detail: { assetId: "asset-0" } }] });
    const response = await send(await picture());
    expect(await response.json()).toEqual({ assetId: "asset-0", reused: true });
    expect(state.put).toHaveBeenCalledTimes(2);
  });

  it("answers 500 when a file cannot be written, and a retry can succeed", async () => {
    state.put.mockRejectedValueOnce(new Error("disk full"));
    const failed = await send(await picture());
    expect(failed.status).toBe(500);
    expect(await failed.json()).toEqual({ code: "unavailable" });
    state.register.mockResolvedValue({ ok: false, issues: [{ code: "asset_hash_taken", path: "sha256", detail: { assetId: "asset-1" } }] });
    expect((await send(await picture())).status).toBe(200);
  });
});
