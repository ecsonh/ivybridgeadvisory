import { NextRequest } from "next/server";
import { authorize, jsonError } from "@/lib/server";
import { calendarAccess, calendarRequest } from "@/lib/calendar";
export async function POST(req: NextRequest) {
  try {
    const { admin, profile } = await authorize(req);
    const { id, manualCancelled } = await req.json();
    if (typeof id !== "string")
      return Response.json({ error: "Invalid appointment" }, { status: 400 });
    const ap = await admin
      .from("appointments")
      .select("*")
      .eq("id", id)
      .single();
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
    const assigned = Boolean(
      assignment && !assignment.error && assignment.data,
    );
    if (!own && !assigned && profile.role !== "admin")
      throw new Error("Forbidden");
    if (ap.data.status !== "confirmed")
      return Response.json(
        { error: "No confirmed Calendar event" },
        { status: 409 },
      );
    if (!ap.data.calendar_event_id) {
      if (own || manualCancelled !== true)
        return Response.json(
          {
            error:
              "Cancel the Google booking using the original confirmation email, then ask your advisor to update the portal.",
          },
          { status: 409 },
        );
      const saved = await admin
        .from("appointments")
        .update({ status: "cancelled" })
        .eq("id", id)
        .eq("status", "confirmed")
        .select("id")
        .maybeSingle();
      if (saved.error || !saved.data)
        return Response.json(
          { error: "Record changed; refresh" },
          { status: 409 },
        );
      return Response.json({ ok: true, manual: true });
    }
    const access = await calendarAccess();
    const removed = await calendarRequest(
      access,
      "calendars/" +
        encodeURIComponent(access.calendar) +
        "/events/" +
        ap.data.calendar_event_id +
        "?sendUpdates=all",
      "DELETE",
    );
    if (!removed.ok && removed.status !== 404 && removed.status !== 410)
      throw new Error("Calendar cancellation failed");
    const saved = await admin
      .from("appointments")
      .update({ status: "cancelled" })
      .eq("id", id)
      .eq("status", "confirmed")
      .select("id")
      .maybeSingle();
    if (saved.error || !saved.data)
      return Response.json(
        { error: "Calendar event removed but record needs reconciliation" },
        { status: 409 },
      );
    await admin.from("calendar_claims").delete().eq("appointment_id", id);
    return Response.json({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
