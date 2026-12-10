import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  remove: vi.fn(),
  deleteRecipes: vi.fn(),
  deleteUser: vi.fn(),
  signOut: vi.fn(),
  audit: vi.fn(),
  redirect: vi.fn(),
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({ auth: { signInWithPassword: async () => ({ error: null }) } }),
}));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/lib/auth", () => ({
  requireUser: async () => ({
    user: { id: "account", email: "account@example.com" },
    supabase: { auth: { signOut: mocks.signOut } },
  }),
}));
vi.mock("@/lib/env", () => ({ publicEnv: () => ({}) }));
vi.mock("@/lib/security/audit", () => ({ audit: mocks.audit }));
vi.mock("@/lib/security/rate-limit", () => ({ rateLimit: async () => true }));
vi.mock("@/lib/security/request", () => ({
  clientIp: async () => "127.0.0.1",
  hashIdentifier: () => "hashed",
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    storage: { from: () => ({ list: mocks.list, remove: mocks.remove }) },
    from: () => ({ delete: () => ({ eq: mocks.deleteRecipes }) }),
    auth: { admin: { deleteUser: mocks.deleteUser } },
  }),
}));

import { deleteAccount } from "./actions";

function submitDeletion() {
  const form = new FormData();
  form.set("password", "test password");
  form.set("confirm", "DELETE");
  return deleteAccount({ status: "idle" }, form);
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.list.mockResolvedValue({ data: [], error: null });
  mocks.remove.mockResolvedValue({ data: [{ name: "photo.webp" }], error: null });
  mocks.deleteRecipes.mockResolvedValue({ error: null });
  mocks.deleteUser.mockResolvedValue({ error: null });
  mocks.redirect.mockImplementation(() => { throw new Error("account deleted redirect"); });
});

describe("account deletion", () => {
  it("keeps the account when the photo folder cannot be listed", async () => {
    mocks.list.mockResolvedValue({ data: null, error: new Error("storage unavailable") });

    await expect(submitDeletion()).resolves.toMatchObject({ status: "error" });
    expect(mocks.deleteRecipes).not.toHaveBeenCalled();
    expect(mocks.deleteUser).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("keeps the account when progress photos cannot be removed", async () => {
    mocks.list.mockResolvedValue({ data: [{ name: "photo.webp" }], error: null });
    mocks.remove.mockResolvedValue({ data: null, error: new Error("storage unavailable") });

    await expect(submitDeletion()).resolves.toMatchObject({ status: "error" });
    expect(mocks.deleteRecipes).not.toHaveBeenCalled();
    expect(mocks.deleteUser).not.toHaveBeenCalled();
  });

  it("keeps the account when recipe cleanup fails", async () => {
    mocks.deleteRecipes.mockResolvedValue({ error: new Error("database unavailable") });

    await expect(submitDeletion()).resolves.toMatchObject({ status: "error" });
    expect(mocks.deleteUser).not.toHaveBeenCalled();
  });

  it("checks that the photo folder is empty before deleting the account", async () => {
    mocks.list
      .mockResolvedValueOnce({ data: [{ name: "photo.webp" }], error: null })
      .mockResolvedValueOnce({ data: [{ name: "orphan.webp" }], error: null });

    await expect(submitDeletion()).rejects.toThrow("account deleted redirect");
    expect(mocks.list).toHaveBeenCalledTimes(3);
    expect(mocks.list).toHaveBeenCalledWith("account", { limit: 100 });
    expect(mocks.remove).toHaveBeenNthCalledWith(1, ["account/photo.webp"]);
    expect(mocks.remove).toHaveBeenNthCalledWith(2, ["account/orphan.webp"]);
    expect(mocks.list.mock.invocationCallOrder[2]).toBeLessThan(mocks.deleteUser.mock.invocationCallOrder[0]);
    expect(mocks.deleteUser).toHaveBeenCalledWith("account");
    expect(mocks.signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(mocks.redirect).toHaveBeenCalledWith("/account-deleted");
  });
});
