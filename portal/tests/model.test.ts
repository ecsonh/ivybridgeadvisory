import test from "node:test";
import assert from "node:assert/strict";
import {
  progress,
  nextDeadline,
  taipeiTime,
  inputTime,
  safeHttp,
  validateFile,
  googleEventId,
} from "../lib/model.ts";
import type { Task, Application } from "../lib/model.ts";
const task = (
  status: Task["status"],
  due_at: string | null,
  title = "test",
): Task => ({
  id: title,
  student_id: "s",
  application_id: null,
  title,
  status,
  notes: "",
  due_at,
});
test("progress reflects completed tasks and empty list is zero", () => {
  assert.equal(progress([]), 0);
  assert.equal(progress([task("done", null), task("doing", null)]), 50);
});
test("deadlines skip completed/overdue tasks and submitted applications", () => {
  const base = {
    id: "a",
    student_id: "s",
    program_id: "p",
    target: "match",
    programs: null,
    deadline_note: "",
    notes: "",
  };
  const apps: Application[] = [
    { ...base, status: "submitted", deadline: "2027-01-02T00:00:00Z" },
    { ...base, status: "ready", deadline: "2027-01-05T00:00:00Z" },
  ];
  const n = nextDeadline(
    apps,
    [
      task("done", "2027-01-01T00:00:00Z"),
      task("todo", "2026-12-30T00:00:00Z"),
      task("todo", "2027-01-03T00:00:00Z", "upcoming"),
    ],
    Date.parse("2027-01-01T00:00:00Z"),
  );
  assert.equal(n?.label, "upcoming");
});
test("Taipei date input round trip is independent of system timezone", () => {
  assert.equal(taipeiTime("2027-01-03T16:30"), "2027-01-03T08:30:00.000Z");
  assert.equal(inputTime("2027-01-03T08:30:00.000Z"), "2027-01-03T16:30");
  assert.equal(taipeiTime(""), null);
});
test("untrusted links, file validation and deterministic Calendar id", () => {
  assert.equal(safeHttp("javascript:alert(1)"), null);
  assert.equal(safeHttp("https://example.org"), "https://example.org/");
  assert.throws(() =>
    validateFile({ name: "x.exe", type: "application/octet-stream", size: 5 }),
  );
  assert.throws(() =>
    validateFile({
      name: "x.pdf",
      type: "application/pdf",
      size: 12 * 1024 * 1024,
    }),
  );
  assert.doesNotThrow(() =>
    validateFile({ name: "x.pdf", type: "application/pdf", size: 10 }),
  );
  assert.equal(
    googleEventId("a1234567-1234-4321-9876-a1234567890b"),
    "iba1234567123443219876a1234567890b",
  );
});
