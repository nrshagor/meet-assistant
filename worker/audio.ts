import { execFile } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";
import { UserError } from "../lib/errors.ts";
import { planChunks } from "../lib/result.ts";

const run = promisify(execFile);


// Uploads are untrusted. Without this list a fake "audio" playlist could make ffmpeg open other files or URLs.
const SAFE_INPUT = [
  "-protocol_whitelist", "file",
  "-format_whitelist", "mp3,wav,mov,matroska,webm,ogg,flac,aac,amr,aiff,asf,avi,mpeg,mpegts,caf",
];

async function durationOf(file: string) {
  const { stdout } = await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]);
  return Number(stdout.trim());
}

/** Turns any recording (audio or video) into small mono MP3 parts. */
export async function prepareAudio(input: string, dir: string, maxMinutes: number, chunkMinutes: number) {
  const mp3 = path.join(dir, "full.mp3");
  try {
    await run("ffmpeg", [
      "-v", "error", "-nostdin", ...SAFE_INPUT, "-i", input,
      "-map", "0:a:0", "-t", String(maxMinutes * 60 + 5),
      "-ac", "1", "-ar", "16000", "-b:a", "32k", "-map_metadata", "-1", mp3,
    ], { timeout: 30 * 60_000 });
  } catch (e) {
    console.error("ffmpeg:", String((e as { stderr?: string }).stderr || e).slice(0, 300));
    throw new UserError("We could not read any audio in this file. Try an MP3, M4A, WAV or MP4 recording.");
  }
  const duration = await durationOf(mp3);
  if (!(duration >= 1)) throw new UserError("This recording is empty.");
  if (duration > maxMinutes * 60) {
    throw new UserError(`This recording is longer than ${maxMinutes} minutes. Please split it and upload the parts.`);
  }

  return { duration, mp3, chunks: await split(mp3, duration, dir, chunkMinutes) };
}

export type Chunk = { file: string; start: number; length: number };

async function split(mp3: string, duration: number, dir: string, chunkMinutes: number): Promise<Chunk[]> {
  const starts = planChunks(duration, chunkMinutes * 60);
  if (starts.length === 1) return [{ file: mp3, start: 0, length: duration }];
  const chunks: Chunk[] = [];
  for (const [i, start] of starts.entries()) {
    const file = path.join(dir, `part${i}.mp3`);
    const length = (starts[i + 1] ?? duration) - start;
    await run("ffmpeg", ["-v", "error", "-nostdin", "-ss", String(start), "-i", mp3, "-t", String(length), "-c", "copy", file]);
    chunks.push({ file, start, length });
  }
  return chunks;
}
