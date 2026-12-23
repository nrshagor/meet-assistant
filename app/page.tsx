import Link from "next/link";
import { redirect } from "next/navigation";
import { getPlans, getSettings } from "../lib/billing.ts";
import { config } from "../lib/config.ts";
import { hours, taka } from "../lib/format.ts";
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

      <section id="how">
        <h2>How it works</h2>
        <ol className="steps">
          <li>
            <div><h3>Upload the recording</h3><p>Record on your phone, or use the file Zoom or Google Meet saved. Audio and video both work, up to {hours(config.maxMinutes * 60)} each.</p></div>
            <div className="shot" aria-hidden="true"><div className="drop has-file"><strong>client-meeting.m4a</strong><span>18.4 MB. Click to change.</span></div></div>
          </li>
          <li>
            <div><h3>Choose the language and add names</h3><p>Get the summary in Bangla, English, or the language you spoke. Type who was there, so names are spelled right.</p></div>
            <div className="shot" aria-hidden="true"><p><b>Summary language</b><span className="box">বাংলা</span></p><p><b>Who was there?</b><span className="box">রহিম, সুমি, তানভীর</span></p></div>
          </li>
          <li>
            <div><h3>Wait a few minutes</h3><p>You can close the page. The summary will be under Meetings when it is ready.</p></div>
            <div className="shot" aria-hidden="true"><p><b>Listening to your meeting</b></p><div className="working" /></div>
          </li>
          <li>
            <div><h3>Share the tasks</h3><p>Copy the task list into WhatsApp or Messenger, or save everything as a PDF.</p></div>
            <div className="shot" aria-hidden="true"><div className="actions"><span className="button">Copy tasks</span><span className="button second">Copy everything</span><span className="button second">Save as PDF</span></div></div>
          </li>
        </ol>
        <p><Link href="/guide">Read the full guide in Bangla</Link></p>
      </section>

      <section>
        <h2>What you get from every meeting</h2>
        <dl className="gets">
          <div><dt>Tasks for each person</dt><dd>Who has to do it, what it is, and the deadline if one was said.</dd></div>
          <div><dt>The minute it was said</dt><dd>Each task shows its time in the recording, so you can check it.</dd></div>
          <div><dt>The full transcript</dt><dd>What everyone said, with the time. Press the time of a task to read that moment.</dd></div>
          <div><dt>Tasks nobody took</dt><dd>Listed as &quot;Not assigned&quot;, so they are not forgotten.</dd></div>
          <div><dt>Decisions, key points, open questions</dt><dd>What was agreed, the numbers and problems, and what still needs an answer.</dd></div>
          <div><dt>Bangla and English together</dt><dd>Meetings that mix both languages are fine.</dd></div>
        </dl>
      </section>

      <section id="pricing">
        <h2>Pay for the hours you need</h2>
        <p className="meta">Nothing renews by itself. If you buy again before your time runs out, the hours add up.{free > 0 && ` Every account also gets ${hours(free)} free every 30 days.`}</p>
        <div className="plans">{plans.map((p) => <PlanCard key={p.id} plan={p}><Link className="button" href="/signup">Choose {p.name}</Link></PlanCard>)}</div>
        <p className="meta">With paid time your summaries stay saved.{free > 0 && ` On free time they are deleted after ${config.keepHours} hours.`}</p>
      </section>
      <section>
        <h2>Common questions</h2>
        <div className="faq">
          <details><summary>How is my time counted?</summary><p>By the length of the recording. A 40-minute meeting uses 40 minutes. If we cannot make a summary, you get the time back.</p></details>
          <details><summary>Is my recording kept?</summary><p>No. We delete it as soon as the summary and transcript are ready. Only you can open your summary.{!config.paidTier && " During this test period, Google may use the audio to improve its products and people may review it, so do not upload confidential meetings."}</p></details>
          <details><summary>Does it join my Zoom or Google Meet call?</summary><p>No. Nothing joins your call. You record the meeting yourself and upload the file afterwards.</p></details>
          {free === 0 && plans.length > 0 && <details><summary>Is there a free trial?</summary><p>No. The smallest package is {taka(Math.min(...plans.map((p) => p.price)))}, and you pay only when you want more time.</p></details>}
          <details><summary>How do I pay?</summary><p>Send the money with bKash or Nagad and enter the transaction ID. Your hours are added when we have checked the payment. No card is needed and nothing renews by itself.</p></details>
          <details><summary>Can it make mistakes?</summary><p>Yes. It can mishear a name or miss a task, mostly when the sound is poor or people talk over each other. Check important tasks before you share them.</p></details>
        </div>
      </section>
      {settings.support && <p className="note">Other questions? Contact {settings.support}</p>}
    </>
  );
}
