import { NextRequest } from "next/server";
import { authorize, jsonError } from "@/lib/server";
export async function POST(req: NextRequest) {
  try {
    const { admin, profile } = await authorize(req);
    const { id } = await req.json();
    if (typeof id !== "string")
      return Response.json({ error: "Invalid appointment" }, { status: 400 });
    const ap = await admin
      .from("appointments")
      .select("id,student_id,status,created_at,notification_accepted_at")
      .eq("id", id)
      .maybeSingle();
    if (ap.error || !ap.data) throw new Error("Forbidden");
    const own = profile.role === "student" && ap.data.student_id === profile.id;
    const assignment =
      profile.role === "advisor"
        ? await admin
            .from("advisor_assignments")
            .select("advisor_id")
            .eq("student_id", ap.data.student_id)
            .eq("advisor_id", profile.id)
            .maybeSingle()
        : null;
    if (
      !own &&
      !(assignment && !assignment.error && assignment.data) &&
      profile.role !== "admin"
    )
      throw new Error("Forbidden");
    if (ap.data.notification_accepted_at)
      return Response.json({ accepted: true, alreadyAccepted: true });
    if (
      ap.data.status !== "requested" ||
      Date.now() - Date.parse(ap.data.created_at) > 24 * 3600000
    )
      return Response.json({
        accepted: false,
        reason: "Request no longer eligible for automatic notice",
      });
    const {
      RESEND_API_KEY,
      RESEND_FROM_EMAIL,
      IVYBRIDGE_MEETING_EMAIL,
      PORTAL_ORIGIN,
    } = process.env;
    if (
      !RESEND_API_KEY ||
      !RESEND_FROM_EMAIL ||
      !IVYBRIDGE_MEETING_EMAIL ||
      !PORTAL_ORIGIN
    )
      return Response.json({ accepted: false, reason: "Email not configured" });
    // Restrict repeated notices; requests are still saved even when an email is not accepted.
    const recent = await admin
      .from("appointments")
      .select("id", { count: "exact", head: true })
      .eq("student_id", ap.data.student_id)
      .gte(
        "notification_accepted_at",
        new Date(Date.now() - 3600000).toISOString(),
      );
    if (recent.error || (recent.count ?? 0) >= 3)
      return Response.json({
        accepted: false,
        reason: "Open portal to review the saved request",
      });
    const result = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        Authorization: "Bearer " + RESEND_API_KEY,
        "Idempotency-Key": "portal-appointment/" + id,
      },
      body: JSON.stringify({
        from: RESEND_FROM_EMAIL,
        to: [IVYBRIDGE_MEETING_EMAIL],
        subject: "IvyBridge | New student consultation request",
        text:
          "A consultation request is ready for review in the private student portal: " +
          PORTAL_ORIGIN +
          "\nRequest reference: " +
          id +
          "\nNo meeting has been confirmed yet.",
      }),
      cache: "no-store",
    });
    if (!result.ok)
      return Response.json({
        accepted: false,
        reason: "Email provider did not accept notification",
      });
    const saved = await admin
      .from("appointments")
      .update({ notification_accepted_at: new Date().toISOString() })
      .eq("id", id)
      .is("notification_accepted_at", null);
    if (saved.error)
      return Response.json({
        accepted: false,
        reason:
          "Provider accepted the notice, but its receipt needs reconciliation",
      });
    return Response.json({ accepted: true });
  } catch (error) {
    return jsonError(error);
  }
}
