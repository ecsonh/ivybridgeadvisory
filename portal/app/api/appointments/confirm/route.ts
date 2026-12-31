import { NextRequest } from "next/server";
import { authorize, jsonError } from "@/lib/server";
import {
  calendarAccess,
  calendarRequest,
  createMeeting,
  CalendarPreflightError,
} from "@/lib/calendar";
export async function POST(req: NextRequest) {
  try {
    const { admin, profile } = await authorize(req);
    if (!["admin", "advisor"].includes(profile.role))
      throw new Error("Forbidden");
    const { id, advisorId, scheduledAt, manualMeetUrl } = await req.json();
    if (
      typeof id !== "string" ||
      typeof advisorId !== "string" ||
      typeof scheduledAt !== "string" ||
      !Number.isFinite(Date.parse(scheduledAt)) ||
      Date.parse(scheduledAt) <= Date.now()
    )
      return Response.json(
        { error: "Invalid appointment details" },
        { status: 400 },
      );
    const ap = await admin
      .from("appointments")
      .select("*")
      .eq("id", id)
      .single();
    if (ap.error || !ap.data) throw new Error("Forbidden");
    if (ap.data.status !== "requested")
      return Response.json(
        { error: "Request is no longer pending" },
        { status: 409 },
      );
    const assigned = await admin
      .from("advisor_assignments")
      .select("advisor_id")
      .eq("student_id", ap.data.student_id);
    if (
      assigned.error ||
      !assigned.data.some((a) => a.advisor_id === advisorId) ||
      (profile.role === "advisor" &&
        !assigned.data.some((a) => a.advisor_id === profile.id))
    )
      throw new Error("Forbidden");
    const student = await admin
      .from("students")
      .select("email")
      .eq("id", ap.data.student_id)
      .single();
    const advisor = await admin
      .from("profiles")
      .select("email,role")
      .eq("id", advisorId)
      .single();
    if (student.error || advisor.error || advisor.data.role !== "advisor")
      throw new Error("Forbidden");
    if (manualMeetUrl !== undefined) {
      if (
        typeof manualMeetUrl !== "string" ||
        !/^https:\/\/meet\.google\.com\/[a-z]{3}-[a-z]{4}-[a-z]{3}$/.test(
          manualMeetUrl,
        )
      )
        return Response.json(
          {
            error:
              "Use the Google Meet link from the actual confirmed booking.",
          },
          { status: 400 },
        );
      const outstanding = await admin
        .from("calendar_claims")
        .select("appointment_id")
        .eq("appointment_id", id)
        .maybeSingle();
      if (outstanding.error || outstanding.data)
        return Response.json(
          {
            error:
              "Automatic confirmation is pending; reconcile Google Calendar first.",
          },
          { status: 409 },
        );
      const saved = await admin
        .from("appointments")
        .update({
          status: "confirmed",
          advisor_id: advisorId,
          scheduled_at: scheduledAt,
          meet_url: manualMeetUrl,
        })
        .eq("id", id)
        .eq("status", "requested")
        .select("id")
        .maybeSingle();
      if (saved.error || !saved.data)
        return Response.json(
          { error: "Request has changed. Refresh the workspace." },
          { status: 409 },
        );
      return Response.json({ ok: true, manual: true });
    }
    const access = await calendarAccess();
    const claim = await admin.rpc("claim_calendar_slot", {
      aid: id,
      starts: scheduledAt,
      advisor: advisorId,
    });
    if (claim.error) throw claim.error;
    if (!claim.data)
      return Response.json(
        {
          error:
            "Time is unavailable or another confirmation is pending. Refresh or contact an administrator.",
        },
        { status: 409 },
      );
    let event;
    try {
      event = await createMeeting(access, {
        id,
        when: scheduledAt,
        minutes: 30,
        emails: [
          student.data.email,
          advisor.data.email,
          process.env.IVYBRIDGE_MEETING_EMAIL || "",
        ],
      });
    } catch (e) {
      if (e instanceof CalendarPreflightError) {
        await admin.from("calendar_claims").delete().eq("appointment_id", id);
        return Response.json(
          {
            error:
              "Calendar time unavailable or availability could not be verified. Choose another time or retry.",
          },
          { status: 409 },
        );
      }
      throw e;
    }
    if (!event.meet)
      return Response.json(
        {
          error:
            "Calendar is generating a Meet link. Retry the same time shortly; the request is not yet confirmed.",
        },
        { status: 409 },
      );
    const saved = await admin
      .from("appointments")
      .update({
        status: "confirmed",
        advisor_id: advisorId,
        scheduled_at: scheduledAt,
        meet_url: event.meet,
        calendar_event_id: event.id,
      })
      .eq("id", id)
      .eq("status", "requested")
      .select("id")
      .maybeSingle();
    if (saved.error) throw saved.error;
    if (!saved.data) {
      const current = await admin
        .from("appointments")
        .select("status,calendar_event_id")
        .eq("id", id)
        .single();
      if (
        current.data?.status === "confirmed" &&
        current.data.calendar_event_id === event.id
      )
        return Response.json({ ok: true });
      if (current.data?.status === "cancelled") {
        const removed = await calendarRequest(
          access,
          "calendars/" +
            encodeURIComponent(access.calendar) +
            "/events/" +
            event.id +
            "?sendUpdates=all",
          "DELETE",
        );
        if (removed.ok || removed.status === 404 || removed.status === 410)
          await admin.from("calendar_claims").delete().eq("appointment_id", id);
      }
      return Response.json(
        {
          error:
            "Request changed before confirmation. Refresh and check Calendar.",
        },
        { status: 409 },
      );
    }
    await admin.from("calendar_claims").delete().eq("appointment_id", id);
    return Response.json({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
