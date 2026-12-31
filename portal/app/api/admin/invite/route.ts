import { NextRequest } from "next/server";
import { authorize, jsonError } from "@/lib/server";
export async function POST(req: NextRequest) {
  try {
    const { admin, profile } = await authorize(req);
    if (profile.role !== "admin") throw new Error("Forbidden");
    const { email, name, role } = await req.json();
    if (
      typeof email !== "string" ||
      !/^\S+@\S+\.\S+$/.test(email) ||
      email.length > 250 ||
      typeof name !== "string" ||
      !name.trim() ||
      name.length > 120 ||
      !["student", "advisor"].includes(role)
    )
      return Response.json(
        { error: "Invalid invite details" },
        { status: 400 },
      );
    const normalized = email.trim().toLowerCase();
    const origin = process.env.PORTAL_ORIGIN;
    if (!origin) throw new Error("Server integration not configured");
    const existing = await admin
      .from("profiles")
      .select("id,role")
      .eq("email", normalized)
      .maybeSingle();
    if (existing.error) throw existing.error;
    if (existing.data) {
      if (existing.data.role !== role)
        return Response.json(
          { error: "Account already exists with another role" },
          { status: 409 },
        );
      if (role === "student") {
        const row = await admin
          .from("students")
          .upsert(
            { id: existing.data.id, name: name.trim(), email: normalized },
            { onConflict: "id", ignoreDuplicates: true },
          );
        if (row.error) throw row.error;
      }
      return Response.json({ ok: true, existing: true });
    }
    // Profile access is provisioned through this server route, never from user metadata.
    const invitation = await admin.auth.admin.inviteUserByEmail(normalized, {
      redirectTo: origin,
    });
    if (invitation.error || !invitation.data.user)
      return Response.json(
        {
          error:
            "Invitation failed. Check mail configuration or existing Auth account.",
        },
        { status: 409 },
      );
    const id = invitation.data.user.id;
    const saved = await admin
      .from("profiles")
      .insert({ id, name: name.trim(), email: normalized, role });
    if (saved.error) {
      await admin.auth.admin.deleteUser(id);
      throw saved.error;
    }
    if (role === "student") {
      const row = await admin
        .from("students")
        .insert({ id, name: name.trim(), email: normalized });
      if (row.error) {
        await admin.auth.admin.deleteUser(id);
        throw row.error;
      }
    }
    return Response.json({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
