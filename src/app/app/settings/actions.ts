"use server";

import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { publicEnv } from "@/lib/env";
import { audit } from "@/lib/security/audit";
import { rateLimit } from "@/lib/security/rate-limit";
import { clientIp, hashIdentifier } from "@/lib/security/request";
import { createAdminClient } from "@/lib/supabase/admin";
import { deleteAccountSchema } from "@/lib/validation/account";
import type { FormState } from "@/lib/validation/auth";

/** Hide-numbers mode (security item 49): hides calories and weights across the app. */
export async function setHideNumbers(formData: FormData): Promise<void> {
  const { user, supabase } = await requireUser();
  const hide = formData.get("hide") === "1";
  await supabase.from("profiles").update({ hide_numbers: hide }).eq("id", user.id);
  refresh();
}

/** Checks the password on a throwaway client so the signed-in session isn't touched. */
async function passwordMatches(email: string, password: string) {
  const { supabaseUrl, supabaseAnonKey } = publicEnv();
  const probe = createSupabaseClient(supabaseUrl, supabaseAnonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await probe.auth.signInWithPassword({ email, password });
  return !error;
}

async function deleteProgressPhotos(admin: ReturnType<typeof createAdminClient>, userId: string) {
  const photos = admin.storage.from("progress-photos");
  // List the bucket directly so retries also find files without a database row.
  // Always list from the start because each batch shrinks the folder.
  for (;;) {
    const { data, error } = await photos.list(userId, { limit: 100 });
    if (error) return false;
    if (!data.length) return true;

    const removed = await photos.remove(data.map(({ name }) => `${userId}/${name}`));
    if (removed.error || !removed.data.length) return false;
  }
}

/**
 * Account deletion (GDPR / DPDP right to erasure). Re-checks the password,
 * removes stored photos, then deletes the auth user; every table with user
 * data cascades from auth.users. The audit log keeps only the user id.
 */
export async function deleteAccount(_prev: FormState, formData: FormData): Promise<FormState> {
  const { user, supabase } = await requireUser();
  const parsed = deleteAccountSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: "error", fieldErrors: z.flattenError(parsed.error).fieldErrors };

  const ipHash = hashIdentifier(await clientIp());
  if (!(await rateLimit("accountDelete", ipHash, user.id))) {
    return { status: "error", message: "Too many attempts. Please wait a while and try again." };
  }
  if (!user.email || !(await passwordMatches(user.email, parsed.data.password))) {
    await audit("account_delete_failed", { userId: user.id, ipHash, metadata: { reason: "password" } });
    return { status: "error", fieldErrors: { password: ["That password isn't right"] } };
  }

  const admin = createAdminClient();
  const deleteFailed: FormState = {
    status: "error",
    message: "We couldn't finish deleting your account. Please try again, or contact us for help.",
  };
  if (!(await deleteProgressPhotos(admin, user.id))) {
    await audit("account_delete_failed", { userId: user.id, ipHash, metadata: { reason: "photo_cleanup" } });
    return deleteFailed;
  }

  // Recipe ingredients block deleting foods they use, so drop the recipes before the foods go.
  const { error: recipeError } = await admin.from("recipes").delete().eq("user_id", user.id);
  if (recipeError) {
    await audit("account_delete_failed", { userId: user.id, ipHash, metadata: { reason: "recipe_cleanup" } });
    return deleteFailed;
  }

  const { error } = await admin.auth.admin.deleteUser(user.id);
  if (error) {
    await audit("account_delete_failed", { userId: user.id, ipHash, metadata: { reason: "delete" } });
    return deleteFailed;
  }
  await audit("account_deleted", { userId: user.id, ipHash });
  await supabase.auth.signOut({ scope: "local" });
  redirect("/account-deleted");
}
