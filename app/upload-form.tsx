"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { LANGUAGES } from "../lib/types.ts";

type Props = { maxMb: number; maxHours: string; keepHours: number | null; paidTier: boolean };

export default function UploadForm({ maxMb, maxHours, keepHours, paidTier }: Props) {
  const router = useRouter();
  const xhr = useRef<XMLHttpRequest | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [language, setLanguage] = useState("auto");
  const [people, setPeople] = useState("");
  const [transcript, setTranscript] = useState(true);
  const [over, setOver] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState("");

  useEffect(() => () => xhr.current?.abort(), []);

  function choose(f: File | undefined) {
    if (!f) return;
    const tooBig = f.size > maxMb * 1024 * 1024;
    setError(tooBig ? `This file is larger than ${maxMb} MB. Choose a smaller recording.` : "");
    setFile(tooBig ? null : f);
  }

  function upload(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return setError("Choose a recording first.");
    setError("");
    setProgress(0);
    // XMLHttpRequest because fetch cannot report upload progress.
    const x = (xhr.current = new XMLHttpRequest());
    x.open("POST", "/api/meetings");
    x.setRequestHeader("content-type", "application/octet-stream");
    x.setRequestHeader("x-file-name", encodeURIComponent(file.name));
    x.setRequestHeader("x-language", language);
    x.setRequestHeader("x-people", encodeURIComponent(people));
    x.setRequestHeader("x-transcript", transcript ? "1" : "0");
    x.responseType = "json";
    x.upload.onprogress = (ev) => ev.lengthComputable && setProgress(Math.round((ev.loaded / ev.total) * 100));
    x.onload = () => {
      if (x.status === 201) {
        router.push(`/m/${x.response.id}`);
      } else if (x.status === 401) {
        location.href = "/login";
      } else {
        setProgress(null);
        setError(x.response?.error ?? (x.status === 413 ? "The server refused this file because it is too large." : "The upload failed. Please try again."));
      }
    };
    x.onerror = () => { setProgress(null); setError("The connection was lost. Check your internet and try again."); };
    x.onabort = () => setProgress(null);
    x.send(file);
  }

  const busy = progress !== null;
  return (
    <>
      <form onSubmit={upload} className="upload">
        <label
          className={`drop${over ? " over" : ""}${file ? " has-file" : ""}`}
          onDragOver={(e) => { e.preventDefault(); if (!busy) setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); if (!busy) choose(e.dataTransfer.files[0]); }}
        >
          <input type="file" accept="audio/*,video/*" disabled={busy} onChange={(e) => { choose(e.target.files?.[0]); e.target.value = ""; }} />
          <strong>{file ? file.name : "Choose a recording"}</strong>
          <span>{file ? `${(file.size / 1024 / 1024).toFixed(1)} MB. Click to change.` : `or drop it here. Audio or video, up to ${maxHours} and ${maxMb} MB.`}</span>
        </label>

        <div className="fields">
          <label>
            Summary language
            <select value={language} disabled={busy} onChange={(e) => setLanguage(e.target.value)}>
              {Object.entries(LANGUAGES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <label>
            Who was there? (optional)
            <input value={people} maxLength={500} disabled={busy} placeholder="Rahim, Sumi, Tanvir" onChange={(e) => setPeople(e.target.value)} />
          </label>
        </div>

        <label className="check">
          <input type="checkbox" checked={transcript} disabled={busy} onChange={(e) => setTranscript(e.target.checked)} />
          Also write the full transcript <small>Comes a few minutes after the summary. Uses no extra time.</small>
        </label>

        {error && <p className="error" role="alert">{error}</p>}
        {busy ? (
          <div className="progress">
            <progress max={100} value={progress} aria-label="Upload progress" />
            <span>{progress < 100 ? `Uploading ${progress}%` : "Finishing upload"}</span>
            <button type="button" className="quiet" onClick={() => xhr.current?.abort()}>Cancel</button>
          </div>
        ) : <button type="submit">Make summary</button>}
      </form>

      <p className="note">
        The recording is deleted as soon as the summary and transcript are ready. {keepHours ? `On free time, the summary is deleted after ${keepHours} hours.` : "Your summaries stay saved while you have paid time."}
        {!paidTier && <> <strong>This is a test version:</strong> audio is processed by Google Gemini&apos;s free service, where Google may use it to improve its products and people may review it. Do not upload private or confidential meetings.</>}
        {paidTier && <> Audio is processed by Google Gemini.</>}
      </p>
    </>
  );
}
