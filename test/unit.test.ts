import assert from "node:assert/strict";
import test from "node:test";
import { hours, usedTime } from "../lib/format.ts";
import { formatTime, groupTasks, lineAt, nameSpeakers, normalizeResult, parseTime, parseTranscript, planChunks, tasksAsText } from "../lib/result.ts";

test("time parsing and formatting", () => {
  assert.equal(parseTime("02:05"), 125);
  assert.equal(parseTime("1:02:05"), 3725);
  assert.equal(parseTime("95:10"), 5710);
  for (const bad of ["", "abc", "12", null, "1:2:3:4"]) assert.equal(parseTime(bad), null);
  assert.equal(formatTime(125), "02:05");
  assert.equal(formatTime(3725), "1:02:05");
});

test("long audio is split evenly, short audio is not split", () => {
  assert.deepEqual(planChunks(3600, 5400), [0]);
  assert.deepEqual(planChunks(5500, 5400), [0]);
  assert.deepEqual(planChunks(7200, 5400), [0, 3600]);
  assert.equal(planChunks(14400, 5400).length, 3);
});

test("model output is cleaned and times are shifted to the full recording", () => {
  const r = normalizeResult({
    summary: " ok ", key_points: ["a", 5, ""], tasks: [
      { assignee: " Rahim ", task: "Send invoice", deadline: "", at: "01:00" },
      { assignee: "Karim", task: "Call", deadline: "Friday", at: "99:00" },
      { assignee: "X", task: "" }, null,
    ],
  }, 3600, 3600);
  assert.deepEqual(r.key_points, ["a"]);
  assert.deepEqual(r.decisions, []);
  assert.deepEqual(r.tasks.map((t) => [t.assignee, t.at]), [["Rahim", "1:01:00"], ["Karim", ""]]);
  for (const bad of [null, [], "x", {}, { summary: "" }]) assert.throws(() => normalizeResult(bad));
});

test("tasks are grouped by person with unassigned last", () => {
  const t = (assignee: string, task: string) => ({ assignee, task, deadline: "", at: "" });
  const tasks = [t("", "a"), t("Rahim", "b"), t("rahim", "c"), t("সুমি", "d")];
  assert.deepEqual(groupTasks(tasks).map((g) => [g.name, g.tasks.length]), [["Rahim", 2], ["সুমি", 1], ["", 1]]);
  assert.match(tasksAsText(tasks), /Not assigned\n- a$/);
});

test("time left and used are shown so they add up", () => {
  assert.deepEqual([3600, 7200, 5400, 0, 20].map(hours), ["1 hour", "2 hours", "1 h 30 min", "0 min", "1 min"]);
  assert.deepEqual([usedTime(202), hours(3600 - 202)], ["4 min", "56 min"]);
});

test("transcript lines are read, shifted and protected from loops", () => {
  const raw = "```\n00:05 | Rahim | আমি কাজটা করব।\n[01:10] | Speaker 2 | Okay,\nsounds good.\n00:40 | Rahim | a | b\n" +
    "01:20 | X | হ্যাঁ\n".repeat(20) + "99:00 | X | end\n```";
  const lines = parseTranscript(raw, 900, 900);
  assert.deepEqual(lines[0], { at: "15:05", speaker: "Rahim", text: "আমি কাজটা করব।" });
  assert.equal(lines[1].text, "Okay, sounds good.");
  assert.deepEqual([lines[2].at, lines[2].text], ["16:10", "a | b"], "time never goes back");
  assert.equal(lines.filter((l) => l.text === "হ্যাঁ").length, 3);
  assert.equal(lines.at(-1)!.at, "30:00", "time never passes the end of the part");
  assert.equal(lineAt(lines, "16:15"), 2);
  assert.equal(lineAt(lines, "00:01"), 0);
  assert.deepEqual(parseTranscript(""), []);
});

test("speakers get a name only when it is clear", () => {
  const lines = ["1-1", "1-2", "1-3", "2-1", "2-2"].map((speaker) => ({ at: "00:01", speaker, text: "x" }));
  const names = new Map([["1-1", "Rahim"], ["1-2", "Sumi"], ["1-3", "Sumi"], ["2-1", "Sumi"], ["2-2", ""]]);
  assert.deepEqual(nameSpeakers(lines, names).map((l) => l.speaker), ["Rahim", "Speaker 1", "Speaker 2", "Sumi", "Speaker 3"]);
});
