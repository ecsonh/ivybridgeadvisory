import test from "node:test";
import assert from "node:assert/strict";
import { createMeeting, CalendarPreflightError } from "../lib/calendar.ts";
const id = "a1234567-1234-4321-9876-a1234567890b",
  when = "2027-01-06T02:00:00.000Z";
const a = { token: "dummy", calendar: "test-calendar" },
  params = {
    id,
    when,
    minutes: 30,
    emails: ["student@example.invalid", "advisor@example.invalid"],
  },
  event = {
    id: "iba1234567123443219876a1234567890b",
    start: { dateTime: when },
    extendedProperties: { private: { ivybridgeAppointment: id } },
    hangoutLink: "https://meet.google.com/abc-defg-hij",
    status: "confirmed",
  };
function json(value: unknown, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "content-type": "application/json" },
  });
}
test("calendar confirmation uses the correct attendees, private event, Meet request and invitations", async (t) => {
  let count = 0;
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    count++;
    if (count === 1) return json({}, 404);
    if (count === 2) {
      assert.ok(url.endsWith("/freeBusy"));
      return json({ calendars: { "test-calendar": { busy: [] } } });
    }
    assert.ok(url.endsWith("conferenceDataVersion=1&sendUpdates=all"));
    const body = JSON.parse(init.body as string);
    assert.equal(body.id, event.id);
    assert.equal(body.visibility, "private");
    assert.equal(
      body.conferenceData.createRequest.conferenceSolutionKey.type,
      "hangoutsMeet",
    );
    assert.deepEqual(
      body.attendees.map((x: { email: string }) => x.email),
      params.emails,
    );
    assert.equal(body.end.dateTime, "2027-01-06T02:30:00.000Z");
    return json(event);
  });
  assert.deepEqual(await createMeeting(a, params), {
    id: event.id,
    meet: event.hangoutLink,
  });
  assert.equal(count, 3);
});
test("calendar existing event reuses same id and does not send duplicate invite", async (t) => {
  const fetchMock = t.mock.method(globalThis, "fetch", async () => json(event));
  assert.equal((await createMeeting(a, params)).meet, event.hangoutLink);
  assert.equal(fetchMock.mock.callCount(), 1);
});
test("calendar conflict blocks before event creation", async (t) => {
  let count = 0;
  t.mock.method(globalThis, "fetch", async () =>
    ++count === 1
      ? json({}, 404)
      : json({
          calendars: {
            "test-calendar": {
              busy: [{ start: when, end: "2027-01-06T03:00:00.000Z" }],
            },
          },
        }),
  );
  await assert.rejects(createMeeting(a, params), CalendarPreflightError);
  assert.equal(count, 2);
});
test("calendar mismatched ownership/event time is rejected", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    json({
      ...event,
      extendedProperties: { private: { ivybridgeAppointment: "different" } },
    }),
  );
  await assert.rejects(createMeeting(a, params), /conflict/);
});
