// Stand-in for the Gemini API, for testing without a key. Behaviour is chosen by words in the prompt.
import http from "node:http";
const files = new Map(); const log = []; let n = 0, limited = false;
const notes = {
  speech_found: true, title: "ওয়েবসাইট লঞ্চ প্রস্তুতি",
  summary: "টিম নতুন ওয়েবসাইট লঞ্চের প্রস্তুতি নিয়ে আলোচনা করেছে। পেমেন্ট পেজের কাজ বাকি আছে, তাই লঞ্চ এক সপ্তাহ পিছিয়েছে।",
  key_points: ["পেমেন্ট গেটওয়ের টেস্ট এখনো শেষ হয়নি", "Hosting budget 5,000 টাকা"],
  decisions: ["লঞ্চ আগামী রবিবার হবে"],
  tasks: [
    { assignee: "রহিম", task: "পেমেন্ট পেজের bug ঠিক করা", deadline: "বৃহস্পতিবার", at: "00:10" },
    { assignee: "সুমি", task: "হোমপেজের লেখা ফাইনাল করা", deadline: "", at: "00:20" },
    { assignee: "রহিম", task: "Client-কে demo link পাঠানো", deadline: "আজ রাত", at: "00:30" },
    { assignee: "", task: "Facebook post তৈরি করা", deadline: "", at: "00:40" },
  ],
  open_questions: ["Support নম্বর কোনটা হবে?"],
};
http.createServer(async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c);
  const body = Buffer.concat(chunks); const url = new URL(req.url, `http://${req.headers.host}`);
  const send = (code, data, headers = {}) => { res.writeHead(code, { "content-type": "application/json", ...headers }); res.end(JSON.stringify(data)); };
  if (url.pathname === "/log") return send(200, { log, files: [...files.keys()] });
  if (url.pathname === "/google-token") {
    // The test's "code" is the base64url JSON of the claims Google would return.
    const f = new URLSearchParams(body.toString());
    if (f.get("client_secret") !== "test-secret" || !f.get("code_verifier")) return send(400, { error: "invalid_grant" });
    return send(200, { id_token: `x.${f.get("code")}.x` });
  }
  const entry = { m: req.method, p: url.pathname, bytes: body.length }; log.push(entry);
  if (url.pathname.startsWith("/upload/")) {
    const id = `f${++n}`; files.set(id, 0);
    return send(200, {}, { "x-goog-upload-url": `http://${req.headers.host}/put/${id}`, "x-goog-upload-status": "active" });
  }
  const id = url.pathname.split("/").pop();
  const file = (state) => ({ name: `files/${id}`, uri: `http://mock/files/${id}`, mimeType: "audio/mp3", state });
  if (url.pathname.startsWith("/put/")) return send(200, { file: file("PROCESSING") }, { "x-goog-upload-status": "final" });
  if (url.pathname.includes("/files/")) {
    if (req.method === "DELETE") { files.delete(id); return send(200, {}); }
    return send(200, file("ACTIVE"));
  }
  if (url.pathname.endsWith("/interactions")) {
    const b = JSON.parse(body); const text = JSON.stringify(b.input);
    Object.assign(entry, { model: b.model, store: b.store, format: b.response_format?.type, thinking: b.generation_config?.thinking_level, kinds: b.input.map((i) => i.type) });
    if (text.includes("LIMIT") && !limited) { limited = true; entry.code = 429; return send(429, { error: { code: 429, message: "quota", status: "RESOURCE_EXHAUSTED" } }); }
    if (text.includes("RETIRED") && b.model === "gemini-3.5-flash-lite") { entry.code = 404; return send(404, { error: { code: 404, message: "no model", status: "NOT_FOUND" } }); }
    if (text.includes("SLOW")) await new Promise((r) => setTimeout(r, 8000));
    if (!b.response_format && text.includes("NOTEXT")) { entry.code = 400; return send(400, { error: { code: 400, message: "bad", status: "INVALID_ARGUMENT" } }); }
    const wantsNames = b.response_format?.schema?.properties?.speakers;
    const out = wantsNames ? { speakers: [{ label: "1-1", evidence: "", name: "রহিম" }, { label: "1-2", evidence: "", name: "" }] } : text.includes("SILENT") ? { ...notes, speech_found: false, summary: "", tasks: [] } : notes;
    return send(200, { id: "i1", model: b.model, status: "completed", object: "interaction",
      steps: [{ type: "model_output", content: [{ type: "text", text: b.response_format ? JSON.stringify(out) : "00:05 | Speaker 1 | আচ্ছা, আমি করব।\n00:45 | Speaker 2 | ধন্যবাদ।" }] }],
      usage: { total_input_tokens: 1000, total_output_tokens: 200, total_thought_tokens: 50 } });
  }
  send(404, { error: { code: 404, message: "unknown" } });
}).listen(8080, () => console.log("mock ready"));
