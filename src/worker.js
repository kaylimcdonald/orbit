/* Orbit Worker
   - POST /api/launch: turns a project description (or assignment instructions / rubric)
     into 6-12 suggested tasks using Workers AI.
   - Everything else: the static site (index.html) from the ASSETS binding. */

// Tried in order: if the first model errors or returns nothing usable, the next one is tried.
const MODELS = [
  "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
  "@cf/meta/llama-3.1-8b-instruct"
];

const MAX_TEXT = 6000;        // characters of pasted text sent to the model
const MAX_BODY = 64 * 1024;   // bytes of request body we accept
const MIN_TASKS = 1;          // fewer than this after cleaning = failure
const MAX_TASKS = 12;
const MAX_TITLE = 59;      // "under 60 characters"

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/launch") {
      if (request.method !== "POST") {
        return json({ error: "Use POST." }, 405, { Allow: "POST" });
      }
      return handleLaunch(request, env);
    }

    return env.ASSETS.fetch(request);
  }
};

async function handleLaunch(request, env) {
  // ---- Read and check the input ----
  let body;
  try {
    const raw = await request.text();
    if (raw.length > MAX_BODY) return json({ error: "That text is too long." }, 413);
    body = JSON.parse(raw);
  } catch {
    return json({ error: "Send JSON: { text, deadline, people }." }, 400);
  }
  if (!body || typeof body !== "object") {
    return json({ error: "Send JSON: { text, deadline, people }." }, 400);
  }

  const text = typeof body.text === "string" ? body.text.trim().slice(0, MAX_TEXT) : "";
  if (!text) return json({ error: "Describe the project first." }, 400);

  const deadline = typeof body.deadline === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.deadline)
    ? body.deadline : "";
  const peopleNum = Number(body.people);
  const people = Number.isInteger(peopleNum) && peopleNum >= 1 && peopleNum <= 50 ? peopleNum : 0;

  if (!env.AI || typeof env.AI.run !== "function") {
    return json({ error: "AI is not set up on this Worker." }, 503);
  }

  // ---- Ask the model ----
  const messages = buildMessages(text, deadline, people);
  let lastError = "No response.";
  for (const model of MODELS) {
    try {
      const result = await env.AI.run(model, {
        messages,
        max_tokens: 1200,
        temperature: 0.3
      });
      const tasks = cleanTasks(extractTasks(result));
      if (tasks.length >= MIN_TASKS) return json({ tasks }, 200);
      lastError = "The model's answer had no usable tasks.";
    } catch (err) {
      lastError = "The AI request failed.";
      console.error("Workers AI error (" + model + "):", err && err.message ? err.message : err);
    }
  }
  return json({ error: lastError }, 502);
}

function buildMessages(text, deadline, people) {
  const context = [];
  if (deadline) context.push("Deadline: " + deadline + ".");
  if (people) context.push("Group size: " + people + (people === 1 ? " person." : " people."));

  const system =
    "You plan group projects for students. Break the project into concrete, actionable tasks " +
    "that a group can divide between its members.\n" +
    "Rules:\n" +
    "- Return ONLY a JSON array. No prose, no markdown, no code fences.\n" +
    "- 6 to 12 items. Each item is an object: {\"title\": string, \"effort\": 1 | 2 | 3}.\n" +
    "- title: under 60 characters, starts with a verb, specific to this project.\n" +
    "- effort: 1 = small (under an hour), 2 = medium (a few hours), 3 = large (a day or more).\n" +
    "- If the text includes a grading rubric or marking criteria, make sure every rubric item " +
    "is covered by at least one task.\n" +
    "- Include a final review or proofreading task when there is something to hand in.\n" +
    "Example: [{\"title\":\"Draft the introduction\",\"effort\":2},{\"title\":\"Proofread the final report\",\"effort\":1}]";

  const user =
    (context.length ? context.join(" ") + "\n\n" : "") +
    "Project description, or assignment instructions and rubric:\n\"\"\"\n" + text + "\n\"\"\"\n\n" +
    "Return the JSON array of tasks now.";

  return [
    { role: "system", content: system },
    { role: "user", content: user }
  ];
}

// The model's answer can be a string (usually) or already-parsed JSON. Find the task list in it.
function extractTasks(result) {
  let out = result && typeof result === "object" && "response" in result ? result.response : result;
  if (typeof out === "string") out = parseLoose(out);
  if (out && !Array.isArray(out) && typeof out === "object") {
    out = out.tasks || out.items || out.result || null;
  }
  return Array.isArray(out) ? out : [];
}

// JSON.parse, or the outermost [...] / {...} found in the text (models sometimes add extra words)
function parseLoose(str) {
  const s = str.replace(/```(?:json)?/gi, "").trim();
  try { return JSON.parse(s); } catch { /* keep looking */ }
  const a = s.indexOf("["), b = s.lastIndexOf("]");
  if (a !== -1 && b > a) {
    try { return JSON.parse(s.slice(a, b + 1)); } catch { /* keep looking */ }
  }
  const c = s.indexOf("{"), d = s.lastIndexOf("}");
  if (c !== -1 && d > c) {
    try { return JSON.parse(s.slice(c, d + 1)); } catch { /* give up */ }
  }
  return null;
}

function cleanTasks(list) {
  const seen = new Set();
  const tasks = [];
  for (const item of list) {
    if (tasks.length >= MAX_TASKS) break;
    const rawTitle = typeof item === "string" ? item
      : item && typeof item === "object" ? (item.title ?? item.task ?? item.name) : null;
    if (typeof rawTitle !== "string") continue;
    let title = rawTitle.replace(/\s+/g, " ").replace(/^(?:[-*•]|\d+[.)])\s+/, "").trim();
    if (!title) continue;
    if (title.length > MAX_TITLE) title = title.slice(0, MAX_TITLE - 1).trimEnd() + "…";
    const key = title.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    let effort = Math.round(Number(item && typeof item === "object" ? item.effort : NaN));
    if (!Number.isFinite(effort)) effort = 2;
    effort = Math.min(3, Math.max(1, effort));

    tasks.push({ title, effort });
  }
  return tasks;
}

function json(data, status, extraHeaders) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...(extraHeaders || {})
    }
  });
}
