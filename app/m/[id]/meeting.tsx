"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { formatTime, groupTasks, resultAsText, tasksAsText } from "../../../lib/result.ts";
import type { MeetingView } from "../../../lib/types.ts";

function List({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null;
  return <section><h2>{title}</h2><ul className="points">{items.map((t, i) => <li key={i}>{t}</li>)}</ul></section>;
}

function CopyButton({ label, text }: { label: string; text: string }) {
  const [state, setState] = useState("");
  async function copy() {
    try { await navigator.clipboard.writeText(text); setState("Copied"); } catch { setState("Copy failed"); }
    setTimeout(() => setState(""), 2000);
  }
  return <button type="button" onClick={copy} aria-live="polite">{state || label}</button>;
}

export default function Meeting({ id }: { id: string }) {
  const router = useRouter();
  const [m, setM] = useState<MeetingView | null>(null);
  const [missing, setMissing] = useState(false);
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    async function poll() {
      try {
        const res = await fetch(`/api/meetings/${id}`);
        if (stopped) return;
        if (res.status === 401) { location.href = "/login"; return; }
        if (res.status === 404) return setMissing(true);
        if (!res.ok) throw new Error();
        const data: MeetingView = await res.json();
        if (stopped) return;
        setM(data);
        setOffline(false);
        if (data.status === "done" || data.status === "failed") return;
      } catch {
        if (stopped) return;
        setOffline(true);
      }
      timer = setTimeout(poll, 3000);
    }
    poll();
    return () => { stopped = true; clearTimeout(timer); };
  }, [id]);

  async function remove() {
    if (!confirm("Delete this summary? This cannot be undone.")) return;
    const res = await fetch(`/api/meetings/${id}`, { method: "DELETE" }).catch(() => null);
    if (!res?.ok) return alert("Could not delete it. Please try again.");
    router.push("/app");
    router.refresh();
  }

  if (missing) return <><h1>This summary is gone</h1><p className="lead">It was deleted, or it belongs to another account.</p><Link className="button" href="/app">Upload a recording</Link></>;
  if (!m) return <p className="lead" role="status">{offline ? "Can't reach the server. Trying again." : "Loading"}</p>;
  if (m.status === "failed") return <><h1>No summary this time</h1><p className="error" role="alert">{m.error}</p><Link className="button" href="/app">Upload again</Link></>;

  if (m.status !== "done" || !m.result) {
    return (
      <div role="status">
        <h1>{m.status === "processing" ? "Listening to your meeting" : "Waiting in line"}</h1>
        <p className="lead">
          {m.status === "processing"
            ? "A long meeting can take several minutes."
            : m.ahead ? `${m.ahead} ${m.ahead === 1 ? "meeting is" : "meetings are"} ahead of yours.` : "Yours is next."}
          {" "}You can close this page and find it later under Meetings.
        </p>
        <div className="working" aria-hidden="true" />
        <p className="meta">{offline ? "Connection lost. Trying again." : m.file_name}</p>
        <button type="button" className="quiet" onClick={remove}>Cancel and delete</button>
      </div>
    );
  }

  const r = m.result;
  return (
    <article>
      <h1>{r.title}</h1>
      <p className="meta">
        {new Date(m.created_at).toLocaleDateString(undefined, { dateStyle: "medium" })}
        {m.duration_seconds ? `, ${formatTime(m.duration_seconds)} long` : ""}
        {m.expires_at && <span className="no-print">. Deleted on {new Date(m.expires_at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}, so save a copy.</span>}
      </p>
      <p className="summary">{r.summary}</p>
      <div className="actions no-print">
        {r.tasks.length > 0 && <CopyButton label="Copy tasks" text={tasksAsText(r.tasks)} />}
        <CopyButton label="Copy everything" text={resultAsText(r)} />
        <button type="button" onClick={() => window.print()}>Save as PDF</button>
        <button type="button" className="quiet" onClick={remove}>Delete now</button>
      </div>

      <section>
        <h2>Tasks</h2>
        {!r.tasks.length && <p>No tasks were given in this meeting.</p>}
        {groupTasks(r.tasks).map((g) => (
          <div className={`person${g.name ? "" : " nobody"}`} key={g.name}>
            <h3>{g.name || "Not assigned"}</h3>
            <ul>
              {g.tasks.map((t, i) => (
                <li key={i}>
                  <span>{t.task}</span>
                  {(t.deadline || t.at) && (
                    <small>
                      {t.deadline && <b>{t.deadline}</b>}
                      {t.at && <span title="Time in the recording">at {t.at}</span>}
                    </small>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>
      <List title="Decisions" items={r.decisions} />
      <List title="Key points" items={r.key_points} />
      <List title="Open questions" items={r.open_questions} />
      <p className="note">AI can mishear names and dates. Check important tasks against the recording.</p>
    </article>
  );
}
