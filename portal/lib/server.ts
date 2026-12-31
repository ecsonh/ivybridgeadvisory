import { createClient } from "@supabase/supabase-js";
import { NextRequest } from "next/server";
export function serverClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL,
    key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Server integration not configured");
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
export async function authorize(req: NextRequest) {
  const token = req.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
  if (!token) throw new Error("Unauthorized");
  const admin = serverClient();
  const {
    data: { user },
    error,
  } = await admin.auth.getUser(token);
  if (error || !user) throw new Error("Unauthorized");
  const profile = await admin
    .from("profiles")
    .select("id,email,role")
    .eq("id", user.id)
    .single();
  if (profile.error) throw new Error("Unauthorized");
  return { admin, profile: profile.data };
}
export function jsonError(error: unknown) {
  const message = error instanceof Error ? error.message : "Request failed";
  return Response.json(
    {
      error:
        message === "Unauthorized"
          ? "Unauthorized"
          : message === "Forbidden"
            ? "Forbidden"
            : message === "Server integration not configured"
              ? "Server integration not configured"
              : "Request could not be completed. Check configuration and try again.",
    },
    {
      status:
        message === "Unauthorized" ? 401 : message === "Forbidden" ? 403 : 503,
    },
  );
}
