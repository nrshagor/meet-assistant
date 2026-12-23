import { config } from "../lib/config.ts";
import UploadForm from "./upload-form.tsx";

export const dynamic = "force-dynamic";

export default function Home() {
  return (
    <>
      <h1>Who has to do what after the meeting?</h1>
      <p className="lead">Upload the recording. You get a short summary, the decisions, and a task list for each person.</p>
      <UploadForm maxMb={config.maxUploadMb} maxHours={config.maxMinutes / 60} keepHours={config.keepHours} paidTier={config.paidTier} />
    </>
  );
}
