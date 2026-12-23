import Link from "next/link";
import { redirect } from "next/navigation";
import { getPlans, getSettings } from "../lib/billing.ts";
import { config } from "../lib/config.ts";
import { hours } from "../lib/format.ts";
import { getUser } from "../lib/session.ts";
import { PlanCard } from "./ui.tsx";

export default async function Home() {
  if (await getUser()) redirect("/app");
  const [plans, settings] = await Promise.all([getPlans(), getSettings()]);
  const free = Number(settings.free_minutes) * 60;
  return (
    <>
      <div className="hero">
        <div>
          <h1>Who has to do what after the meeting?</h1>
          <p className="lead">Upload the recording. Get a short summary, the decisions, and a task list for each person, in Bangla or English.</p>
          <Link className="button" href="/signup">{free > 0 ? `Start with ${hours(free)} free` : "Create an account"}</Link>
        </div>
        <figure>
          <div className="people">
            <div className="person"><h3>রহিম</h3><ul><li><span>পেমেন্ট পেজের bug ঠিক করা</span><small><b>বৃহস্পতিবার</b></small></li><li><span>Client-কে demo link পাঠানো</span><small><b>আজ রাত</b></small></li></ul></div>
            <div className="person"><h3>সুমি</h3><ul><li><span>হোমপেজের লেখা ফাইনাল করা</span></li></ul></div>
            <div className="person nobody"><h3>Not assigned</h3><ul><li><span>Facebook post তৈরি করা</span></li></ul></div>
          </div>
          <figcaption className="meta">An example task list</figcaption>
        </figure>
      </div>

      <section className="facts">
        <div><h2>Works with your recordings</h2><p>Phone recordings, Zoom and Google Meet files, audio or video, up to {hours(config.maxMinutes * 60)} each.</p></div>
        <div><h2>Made for sharing</h2><p>Copy the tasks into WhatsApp or save the whole summary as a PDF.</p></div>
        <div><h2>Recordings are not kept</h2><p>We delete the recording as soon as the summary is ready.</p></div>
      </section>

      <section id="pricing">
        <h2>Pay for the hours you need</h2>
        <p className="meta">Nothing renews by itself. If you buy again before your time runs out, the hours add up.{free > 0 && ` Every account also gets ${hours(free)} free every 30 days.`}</p>
        <div className="plans">{plans.map((p) => <PlanCard key={p.id} plan={p}><Link className="button" href="/signup">Choose {p.name}</Link></PlanCard>)}</div>
        <p className="meta">With paid time your summaries stay saved. On free time they are deleted after {config.keepHours} hours.</p>
      </section>
      {settings.support && <p className="note">Questions? Contact {settings.support}</p>}
    </>
  );
}
