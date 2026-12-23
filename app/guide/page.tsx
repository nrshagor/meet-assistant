import Link from "next/link";
import { getSettings } from "../../lib/billing.ts";
import { config } from "../../lib/config.ts";
import { getUser } from "../../lib/session.ts";

export const metadata = { title: "ব্যবহারের নিয়ম" };

const bn = (n: number) => n.toLocaleString("bn-BD", { useGrouping: false });

// In Bangla, with button names in English exactly as they appear on screen.
export default async function Guide() {
  const [user, settings] = await Promise.all([getUser(), getSettings()]);
  const free = Number(settings.free_minutes);
  return (
    <article className="reading guide" lang="bn">
      <h1>কীভাবে ব্যবহার করবেন</h1>
      <p className="lead">মিটিং রেকর্ড করুন, আপলোড করুন, কয়েক মিনিট পরে কার কী কাজ তার তালিকা নিন।</p>

      <h2>১. মিটিং রেকর্ড করুন</h2>
      <ul>
        <li><b>সামনাসামনি মিটিং:</b> ফোনের Voice Recorder চালু করে ফোনটা টেবিলের মাঝখানে রাখুন।</li>
        <li><b>Zoom বা Google Meet:</b> তাদের নিজস্ব Record অপশন ব্যবহার করুন, পরে ফাইলটা ডাউনলোড করুন।</li>
        <li>রেকর্ড করার আগে সবার অনুমতি নিন।</li>
        <li>কাজ দেওয়ার সময় নাম ধরে বলুন, যেমন &quot;রহিম, তুমি বৃহস্পতিবারের মধ্যে করবে।&quot; তাহলে তালিকায় সঠিক নাম আসে।</li>
      </ul>

      <h2>২. আপলোড করুন</h2>
      <p>{free === 0 && "আগে একটা প্যাকেজ কিনতে হবে (নিচে সময় ও পেমেন্ট দেখুন)। এরপর "}লগইন করে <b>Meetings</b> পাতায় যান। সেখানে এই অপশনগুলো দেখবেন:</p>
      <dl>
        <dt>Choose a recording</dt>
        <dd>রেকর্ডিং ফাইলটা বেছে নিন। অডিও বা ভিডিও, সর্বোচ্চ {bn(config.maxMinutes / 60)} ঘণ্টা এবং {bn(config.maxUploadMb)} MB।</dd>
        <dt>Summary language</dt>
        <dd>সারাংশ কোন ভাষায় চান। <b>Same as the meeting</b> রাখলে মিটিংয়ের ভাষাতেই আসবে।</dd>
        <dt>Who was there?</dt>
        <dd>যারা ছিলেন তাদের নাম, কমা দিয়ে। না লিখলেও চলে, তবে লিখলে নামের বানান ঠিক আসে।</dd>
        <dt>Also write the full transcript</dt>
        <dd>টিক রাখলে কে কী বলেছেন তার পুরোটা লেখা হয়। সারাংশের কয়েক মিনিট পরে আসে, বাড়তি সময় কাটা হয় না।</dd>
        <dt>Make summary</dt>
        <dd>চাপ দিলে আপলোড শুরু হয়। আপলোড শেষ না হওয়া পর্যন্ত পাতাটা খোলা রাখুন, এরপর বন্ধ করলেও সমস্যা নেই।</dd>
      </dl>

      <h2>৩. ফলাফল দেখুন</h2>
      <dl>
        <dt>Tasks</dt>
        <dd>প্রতিটি মানুষের কাজ আলাদা করে, সময়সীমাসহ। পাশের সময়টা, যেমন <b>at 12:40</b>, রেকর্ডিংয়ের কোথায় কথাটা বলা হয়েছে তা দেখায়। ট্রান্সক্রিপ্ট থাকলে সময়টায় চাপ দিন, ঠিক সেই কথাটা দেখতে পাবেন।</dd>
        <dt>Not assigned</dt>
        <dd>যে কাজ করতে হবে, কিন্তু কে করবে তা পরিষ্কার নয়।</dd>
        <dt>Decisions, Key points, Open questions</dt>
        <dd>কী সিদ্ধান্ত হলো, কোন তথ্য জরুরি, আর কোন প্রশ্নের উত্তর এখনো বাকি।</dd>
      </dl>
      <dl>
        <dt>Transcript</dt>
        <dd>পুরো মিটিংয়ের লেখা। কে বলছেন তা গলা শুনে অনুমান করা, তাই নাম মাঝে মাঝে ভুল হতে পারে। নিশ্চিত না হলে <b>Speaker 1</b> এভাবে লেখা থাকে।</dd>
      </dl>
      <p>কাজ ভাগ করার আগে নাম ও তারিখ একবার মিলিয়ে নিন। AI কখনো ভুল শুনতে পারে।</p>

      <h2>৪. সবার সাথে ভাগ করুন</h2>
      <dl>
        <dt>Copy tasks</dt><dd>শুধু কাজের তালিকা কপি হয়। WhatsApp বা Messenger গ্রুপে পেস্ট করুন।</dd>
        <dt>Copy everything</dt><dd>সারাংশসহ সবকিছু কপি হয়।</dd>
        <dt>Copy transcript</dt><dd>পুরো কথোপকথন কপি হয়।</dd>
        <dt>Save as PDF</dt><dd>প্রিন্টের জানালা খুলবে। সেখানে প্রিন্টারের জায়গায় <b>Save as PDF</b> বেছে নিন। ট্রান্সক্রিপ্টও চাইলে আগে সেটা খুলে নিন।</dd>
        <dt>Delete now</dt><dd>সারাংশটা সাথে সাথে মুছে যায়, আর ফেরত আনা যায় না।</dd>
      </dl>

      <h2>সময় ও পেমেন্ট</h2>
      <ul>
        {free > 0 && <li>প্রতি ৩০ দিনে {bn(free)} মিনিট ফ্রি।</li>}
        <li>রেকর্ডিং যত লম্বা, তত সময় কাটা হয়। সারাংশ বানানো না গেলে সময় ফেরত পাবেন।</li>
        <li>কত বাকি আছে আর কোন মিটিংয়ে কত গেছে, তা <b>Time and billing</b> পাতায় দেখুন।</li>
        <li>কিনতে প্যাকেজ বেছে নিন, কুপন থাকলে লিখে <b>Apply</b> চাপুন, bKash বা Nagad-এ টাকা পাঠিয়ে TrxID দিন। আমরা মিলিয়ে দেখার পর সময় যোগ হবে।</li>
        {free > 0 && <li>ফ্রি সময়ে বানানো সারাংশ {bn(config.keepHours)} ঘণ্টা পরে মুছে যায়।</li>}
        <li>কেনা সময় থাকলে সারাংশ থেকে যায়।</li>
      </ul>

      <h2>সমস্যা হলে</h2>
      <dl>
        <dt>কথা শোনা যায়নি বা কাজ বাদ পড়েছে</dt><dd>ফোন বক্তার কাছে রেখে, কম শব্দের জায়গায় রেকর্ড করুন। একসাথে কয়েকজন কথা বললে ভুল বেশি হয়।</dd>
        <dt>&quot;The AI service is busy&quot;</dt><dd>কিছুক্ষণ পরে আবার আপলোড করুন। এর জন্য সময় কাটা হয় না।</dd>
        <dt>পাসওয়ার্ড ভুলে গেছেন</dt><dd>{settings.support ? `${settings.support}-এ যোগাযোগ করুন` : "সাপোর্টে যোগাযোগ করুন"}, আমরা নতুন পাসওয়ার্ডের লিংক দেব।</dd>
      </dl>
      <p><Link className="button" href={user ? "/app" : "/signup"}>{user ? "মিটিং আপলোড করুন" : "অ্যাকাউন্ট খুলুন"}</Link></p>
    </article>
  );
}
