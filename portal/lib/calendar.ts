import { googleEventId } from "./model.ts";
export async function calendarAccess() {
  const {
    GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET,
    GOOGLE_REFRESH_TOKEN,
    GOOGLE_CALENDAR_ID,
  } = process.env;
  if (
    !GOOGLE_CLIENT_ID ||
    !GOOGLE_CLIENT_SECRET ||
    !GOOGLE_REFRESH_TOKEN ||
    !GOOGLE_CALENDAR_ID
  )
    throw new Error("Server integration not configured");
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: GOOGLE_CLIENT_ID,
      client_secret: GOOGLE_CLIENT_SECRET,
      refresh_token: GOOGLE_REFRESH_TOKEN,
      grant_type: "refresh_token",
    }),
    cache: "no-store",
  });
  if (!r.ok) throw new Error("Calendar authorization failed");
  const { access_token } = await r.json();
  if (!access_token) throw new Error("Calendar authorization failed");
  return { token: access_token as string, calendar: GOOGLE_CALENDAR_ID };
}
export async function calendarRequest(
  access: { token: string; calendar: string },
  path: string,
  method = "GET",
  body?: unknown,
) {
  return fetch("https://www.googleapis.com/calendar/v3/" + path, {
    method,
    headers: {
      Authorization: "Bearer " + access.token,
      "Content-Type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
}
export class CalendarPreflightError extends Error {}
export async function createMeeting(
  access: { token: string; calendar: string },
  params: { id: string; when: string; minutes: number; emails: string[] },
) {
  const id = googleEventId(params.id),
    path = "calendars/" + encodeURIComponent(access.calendar) + "/events";
  let response = await calendarRequest(access, path + "/" + id);
  if (response.status === 404) {
    // The organization's calendar is the schedule authority.
    const end = new Date(
      Date.parse(params.when) + params.minutes * 60000,
    ).toISOString();
    const busy = await calendarRequest(access, "freeBusy", "POST", {
      timeMin: params.when,
      timeMax: end,
      items: [{ id: access.calendar }],
    });
    if (!busy.ok)
      throw new CalendarPreflightError("Calendar availability check failed");
    const slots = (await busy.json()).calendars?.[access.calendar];
    if (!slots || slots.errors?.length || slots.busy?.length)
      throw new CalendarPreflightError("Calendar time unavailable");
    response = await calendarRequest(
      access,
      path + "?conferenceDataVersion=1&sendUpdates=all",
      "POST",
      {
        id,
        summary: "IvyBridge | Student consultation",
        start: { dateTime: params.when },
        end: { dateTime: end },
        attendees: [...new Set(params.emails.filter(Boolean))].map((email) => ({
          email,
        })),
        visibility: "private",
        conferenceData: {
          createRequest: {
            requestId: id,
            conferenceSolutionKey: { type: "hangoutsMeet" },
          },
        },
        extendedProperties: { private: { ivybridgeAppointment: params.id } },
      },
    );
    if (response.status === 409)
      response = await calendarRequest(access, path + "/" + id);
  }
  if (!response.ok) throw new Error("Calendar event creation failed");
  let event = await response.json();
  if (
    event.extendedProperties?.private?.ivybridgeAppointment !== params.id ||
    Date.parse(event.start?.dateTime) !== Date.parse(params.when) ||
    event.status === "cancelled"
  )
    throw new Error("Calendar event conflict");
  for (let i = 0; !event.hangoutLink && i < 4; i++) {
    await new Promise((r) => setTimeout(r, 500));
    const check = await calendarRequest(access, path + "/" + id);
    if (!check.ok) break;
    event = await check.json();
  }
  return {
    id,
    meet:
      typeof event.hangoutLink === "string" &&
      event.hangoutLink.startsWith("https://meet.google.com/")
        ? (event.hangoutLink as string)
        : null,
  };
}
