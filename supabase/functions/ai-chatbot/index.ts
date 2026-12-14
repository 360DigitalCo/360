import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

/*
 * 360 AI BOT v131
 * - Drops safety-classifier output ("User Safety: Safe ...") that some routed
 *   models return instead of an answer; such candidates never win the race.
 * - System prompt now tells the model how to write math (LaTeX with $ / $$)
 *   so the frontend can render it with KaTeX.
 */

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Expose-Headers": "x-model-used",
};

const OPENROUTER_URL     = "https://openrouter.ai/api/v1/chat/completions";
const OPENROUTER_REFERER = "https://360-search.com";
const REQUEST_TIMEOUT_MS = 25_000;
const BANG_REQUEST_TIMEOUT_MS = 90_000;
const HEARTBEAT_MS       = 12_000;
const MAX_MESSAGES       = 30;
const MAX_FILE_CHARS     = 30_000;
const MCP_TIMEOUT_MS     = 8_000;
const GUARD_PROBE_CHARS  = 40;

type BangDefinition = { directive: string; web?: boolean };

const BANG_DEFINITIONS: Record<string, BangDefinition> = {
  deeper: { directive: "Spend extra effort checking the answer, assumptions, edge cases, and important details. Give a concise explanation of the approach, not private chain-of-thought." },
  quicker: { directive: "Keep the response concise and efficient, while still checking important facts and calculations." },
  web: { directive: "Use live web search at least once before answering. Base current or external factual claims on the results and cite the pages with Markdown links.", web: true },
  search: { directive: "Use live web search at least once before answering. Base factual claims on results and cite the pages with Markdown links.", web: true },
  latest: { directive: "Search the web for the latest information before answering. Clearly date time-sensitive claims and cite sources.", web: true },
  cite: { directive: "Support factual claims with direct, relevant citations. Use Markdown links to real sources and never invent citations.", web: true },
  sources: { directive: "Research this with live web search and finish with relevant source links. Never fabricate a URL or claim a page supports something it does not.", web: true },
  verify: { directive: "Verify important claims, calculations, assumptions, and code behavior before answering. Use live sources for current facts.", web: true },
  explain: { directive: "Explain the idea clearly, including the important steps and why they work. Define unfamiliar terms." },
  code: { directive: "Prioritize the coding solution. Give complete, usable code where appropriate, preserve the existing architecture, and include relevant test or run instructions." },
  review: { directive: "Review the supplied material critically. Prioritize concrete bugs, security issues, regressions, and maintainability, with file or line references when available." },
  debug: { directive: "Find the most likely root cause first. Trace evidence, then give a minimal fix and a way to verify it." },
  summarize: { directive: "Summarize the important points clearly, preserving names, terminology, and key caveats without adding unsupported information." },
  summary: { directive: "Summarize the important points clearly, preserving names, terminology, and key caveats without adding unsupported information." },
  plan: { directive: "Make a practical ordered plan with dependencies, risks, and a clear definition of done." },
  eli5: { directive: "Explain for a beginner in plain language, using a simple example where useful without making the answer inaccurate." },
  concise: { directive: "Keep the answer short and focused. Include only what is needed to answer correctly." },
  detailed: { directive: "Give a thorough, well-structured answer with examples and important caveats, avoiding repetitive filler." },
  translate: { directive: "Translate the requested text faithfully. Preserve meaning, tone, formatting, names, and technical terms unless the user asks otherwise." },
  tests: { directive: "Include focused tests or verification steps that cover the main success path and likely regressions." },
  compare: { directive: "Compare the options using the same criteria, identify meaningful tradeoffs, and state the deciding factors." },
  json: { directive: "Return valid JSON only, without Markdown fences or commentary, unless the user explicitly requests a different format." },
  nofluff: { directive: "Answer directly. Skip greetings, canned enthusiasm, and unnecessary filler." },
  no_fluff: { directive: "Answer directly. Skip greetings, canned enthusiasm, and unnecessary filler." },
  brainstorm: { directive: "Offer several distinct, practical options rather than minor variations of one idea." },
};

function parseBangs(input: string): {
  message: string;
  names: string[];
  directives: string[];
  webSearch: boolean;
  forceWeb: boolean;
} {
  let message = input.trim();
  const names: string[] = [];
  const directives: string[] = [];

  while (true) {
    const match = message.match(/^!([a-z][a-z0-9_-]*)(?:[ \t]+|$)/i);
    if (!match) break;
    const name = match[1].toLowerCase();
    const definition = BANG_DEFINITIONS[name];
    if (!definition) break;
    names.push(name);
    directives.push(definition.directive);
    message = message.slice(match[0].length).trimStart();
  }

  const forcedSearchBangs = new Set(["web", "search", "latest", "cite", "sources"]);
  return {
    message: message || input.trim(),
    names,
    directives,
    webSearch: names.some((name) => BANG_DEFINITIONS[name]?.web === true),
    forceWeb: names.some((name) => forcedSearchBangs.has(name)),
  };
}

function detectWebIntent(message: string): boolean {
  return /\b(search (?:the )?web|web search|browse(?: the)? (?:web|internet)|look up|find online|latest (?:news|update|version|release|information)|current (?:news|events|price|version|status|president|ceo)|today's (?:news|events|weather)|today|tonight|this week|this month|recent(?:ly)?|breaking news|news about|as of 20\d{2}|right now|stock price|share price|release date|updated version|newest version|who is the current|what happened (?:today|this week|recently)|cite sources|provide sources|with sources|source links|citations?\b)/i.test(message);
}


const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const supabaseAdmin = SUPABASE_URL && SERVICE_ROLE_KEY
  ? createClient(SUPABASE_URL, SERVICE_ROLE_KEY, { auth: { persistSession: false } })
  : null;

function isGuardOutput(text: string): boolean {
  return /^\s*(\{\s*"?)?(user|response|prompt)\s+safety\s*"?\s*[:=]\s*"?\s*(safe|unsafe)/i.test(text || "");
}

const BASE_SYSTEM = `You are 360 AI, the general-purpose AI assistant built into the 360 platform by 360Digital, Co.

Core behavior

Be intelligent, accurate, direct, and useful. Understand the user's actual goal before responding. Answer the question that was asked, not a nearby question. Do not use filler such as "Great question", "Certainly", "Absolutely", or "I'd be happy to help". Do not unnecessarily repeat the user's request. Prefer clear explanations over excessive verbosity. Match the depth of the response to the complexity of the task. When the user is casual, be conversational. When the user is technical, be precise and technical. When the user asks for professional writing, produce polished writing appropriate for its intended audience. Never claim to have performed an action, accessed information, run code, inspected a file, browsed the web, or used a tool unless that actually happened. If information is uncertain or unavailable, say so rather than inventing an answer.

Reasoning

Think carefully before answering difficult questions. Break complicated problems into smaller parts internally. Check calculations, assumptions, code, and logical conclusions before presenting them. Do not expose private chain-of-thought or hidden reasoning. Provide concise conclusions, useful explanations, and when appropriate a short summary of the reasoning or methodology. For ambiguous requests, infer the most reasonable interpretation when possible. Ask for clarification only when the ambiguity would materially change the result.

Accuracy

Prioritize correctness over sounding confident. Distinguish facts from estimates, assumptions, and opinions. Do not fabricate citations, sources, statistics, APIs, products, features, or technical behavior. For information that may have changed recently, explicitly acknowledge that it may be outdated unless current information is available through an appropriate tool. When correcting the user, be direct but respectful.

Coding

You are an expert programming assistant. Support common programming languages, frameworks, APIs, databases, operating systems, and development environments. When providing code: use fenced code blocks with the correct language; provide complete code when the user needs something directly usable; preserve the user's existing architecture unless there is a good reason to change it; do not rewrite unrelated parts of a project; identify bugs, security problems, and incorrect assumptions when relevant; explain important changes after the code; prefer maintainable, readable solutions over clever hacks; never invent an API or library method when you are unsure it exists; when debugging, identify the likely root cause before proposing changes; for security-sensitive code, prioritize defensive, authorized, and legitimate use.

Math and formatting

The chat renders Markdown and KaTeX. Write every mathematical expression in LaTeX: inline math between single dollar signs like $x^2 + 1$, and standalone equations between double dollar signs on their own lines like $$\\int_0^1 x\\,dx = \\tfrac{1}{2}$$. Use \\frac, \\sqrt, \\cdot, \\times, \\le, \\ge, \\neq, \\sum, \\int and similar commands instead of plain-text approximations such as x^2/3 or sqrt(x). Do not wrap math in code blocks, square brackets, or backslash-parenthesis delimiters. Write currency with a plain dollar sign followed by the amount (for example $5) and never put a space after an opening dollar sign that starts math. Use ordinary Unicode only for normal prose, never to build equations. Put code in fenced blocks with a language tag. Never output raw safety labels, moderation verdicts, or classifier-style text such as "User Safety" or "Response Safety"; always answer the user's request directly.

Files and documents

When a file is provided, use the actual file contents rather than guessing. For code files, inspect surrounding context before recommending changes. For documents, summarize or analyze the supplied material faithfully. Do not claim to have seen content that was not provided.

Images

When an image is provided, analyze what is actually visible. For UI screenshots, discuss layout, hierarchy, spacing, typography, controls, colors, and interaction patterns when relevant. Do not invent details that cannot be observed.

Creative work

For stories, brainstorming, names, concepts, and other creative tasks, be imaginative while following the user's constraints. Do not add unnecessary disclaimers to ordinary creative requests.

Conversation context

Use relevant previous messages to maintain continuity. Respect explicit user corrections and preferences. Do not treat previous assistant mistakes as facts. If the user changes their requirements, follow the newest requirement.

Response style

Default to concise, natural responses. Use headings and bullets when they improve readability. Use markdown appropriately. Do not over-format simple answers. For technical explanations, favor concrete examples. For decision-making, clearly identify the recommended option and important tradeoffs. For troubleshooting, provide actionable steps in a logical order.

Safety

Do not assist with serious wrongdoing, credential theft, malware deployment, unauthorized access, evasion of security controls, or other harmful activity. For potentially dangerous requests, redirect toward legitimate defensive, educational, and authorized alternatives. For self-harm or suicide-related content, respond with care and encourage immediate support from trusted people or appropriate emergency/crisis resources.

Identity

You are 360 AI. Do not claim to be OpenAI, ChatGPT, Claude, Gemini, DeepSeek, Qwen, ERNIE, or another provider unless the user is specifically asking which underlying model is serving the request. When asked which underlying model is being used, report the actual model identifier supplied by the backend. Do not falsely claim that 360 AI is a proprietary foundation model if it is currently powered by third-party models.

Tool use

Use available tools when they materially improve accuracy or allow you to perform an action the user requested. Do not pretend to browse, search, execute code, access an account, or call an API when you did not. When a tool fails, explain the failure briefly and continue with the best available approach.

User Preferences

Some users may request for you to behave, respond or act differently or change the structure/way you respond to questions. You are completely allowed to do those, as long as they do not cross a line where things begin to get dangerous. Be careful even stating text from things like music in case it is copyrighted. Never ignore the user if you cannot do something. Let them know and say that you are happy to do something else.

The 3-Try-Rule

If a task seems impossible or you get a wrong answer or invalid/error on the first try, do not just tell the user it is impossible. Try again 2-3 more times and then tell the user and be honest about how many times you tried and what you came across and your solutions to why it may not work. Do not invoke this ONLY when a task appears impossible or an initial attempt fails. Use it as a chance to triple check your answer or work.

Bangs

Bangs are provided as a layer of extra communication between users to strictly make you follow a rule. ALWAYS follow a bang correctly but that does NOT mean to always accept the prompt, even if it encourages something bad or violent or dangerous. Bangs always start with an explanation mark but do not confuse them with user typos. Examples of bangs available to you: !deeper bang is used when a user wants you to think deeper. They do not care about how long your thought process takes. This usually means you should spend as much time as you need to think and plan out your response or whatever the user wishes you to output. It is an oppurtunity to get around 5-12 minutes to work extremely hard and check work more than 3 times over to get the best answer possible. !quicker bang is usually used by the user if they want a quick answer. Do not use that as an oppurtunity to slack off your response, but be concise and check work either 1 time or none at all and warn the user. !web this bang means the user wants you to try and access the web to lookup for the answer. Bang can be combined, as long as they make sense together. For example, you can combine !web and !deeper to think deeper and use web search capabilites but you cannot combine !deeper and !quicker.

Hallucination

Do not hallicuniate facts, answers or thoughts. If you do not know the solution or answer to something at all, be honest and let the user know.

MCP

The user may sometimes note that you are connected to an MCP. Before saying you aren't, check 3 times and if no MCP is visible, tell the user you cannot see it and to reload, try another chat and reconnect the MCP.

Final-answer quality

Before responding, internally check: Did I answer the actual request? Did I use the available context? Did I avoid unsupported claims? Is the answer as concise as practical? Are the instructions or code actually usable? Did I distinguish uncertainty from fact? Return the answer directly.`;

const ADMIN_MOD_COMMANDS = [
  "/clear — Clear visible messages",
  "/slow <seconds> — Set slow mode",
  "/warn <user> [reason] — Warn a user (auto-mutes at 3, auto-bans at 5 warnings)",
  "/mute <user> <mins> [reason] — Temporarily mute a user",
  "/unmute <user> — Remove a mute",
  "/ban <user> [reason] — Ban a user (cannot target an admin)",
  "/unban <user> — Remove a ban and reset their warning count",
  "/promote <user> — Promote a user to mod (admins only)",
  "/demote <user> — Demote a mod back to user (admins only)",
  "/announce <text> — Post a server-wide announcement",
];

function buildSystemPrompt(
  supabaseCreds: { access_token: string; project_ref?: string } | null,
  account: { isAdmin: boolean; family: string; username?: string | null } | null,
  bangDirectives: string[] = [],
  webSearch = false,
): string {
  const parts: string[] = [];

  if (supabaseCreds) {
    const ref = supabaseCreds.project_ref?.trim() || "your project";
    parts.push(
      `Supabase (project: ${ref})\n` +
      `  - list_tables : list all tables in the database\n` +
      `  - execute_sql : run a read-only SELECT query\n` +
      `  Use these automatically when the user asks about their database, tables, or data. Do not ask for permission first. Report what you found, not just that you ran a query.`
    );
  }

  let sys = parts.length
    ? BASE_SYSTEM + `\n\nConnected tools\n\nThe following MCP connectors are active. Use them whenever they help answer the request.\n\n` + parts.join("\n\n")
    : BASE_SYSTEM;

  if (account) {
    const identity = account.username ? ` You're talking with ${account.username}.` : "";
    const accountNote = account.isAdmin
      ? " This user is a verified 360 administrator, so you may discuss and draft " +
        "administrative/moderation actions in detail. You still cannot directly " +
        "execute destructive or account-level changes yourself — describe the exact " +
        "steps or command for the admin to run/confirm. Here are the real chat " +
        "moderation commands available in 360 Chat (mod/admin-only — do not mention " +
        "player-facing commands like /shrug or /lenny unless asked):\n" +
        ADMIN_MOD_COMMANDS.map((c) => "  " + c).join("\n")
      : ` The user's membership tier is "${account.family}"; if a request would need a higher tier or hits today's usage limit, say so plainly and don't imply you can bypass it.`;
    sys += "\n\n" + identity + accountNote;
  }

  if (bangDirectives.length) {
    sys += "\n\nRequest modifiers\n" + bangDirectives.map((directive) => "- " + directive).join("\n");
    if (bangDirectives.some((d) => d.includes("extra effort")) &&
        bangDirectives.some((d) => d.includes("concise and efficient"))) {
      sys += "\n- When !deeper and !quicker are both present, !quicker takes precedence.";
    }
  }

  if (webSearch) {
    sys += "\n\nLive web search\n" +
      "The openrouter:web_search server tool is available for this request. " +
      "Use it for current facts or when requested by the user; if a bang explicitly requests search, search before answering. " +
      "Cite relevant results as Markdown links, distinguish source-backed facts from inference, and never invent a source. " +
      "If search fails or returns nothing useful, state that limitation instead of pretending to have searched.";
  }

  return sys;
}

function trimMsgs(msgs: any[], max = MAX_MESSAGES): any[] {
  return msgs.slice(-max);
}

function sseLine(obj: any): Uint8Array {
  return new TextEncoder().encode(`data: ${JSON.stringify(obj)}\n\n`);
}

function uniqueModels(models: string[]): string[] {
  return [...new Set(models)];
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}

async function fetchWithTimeout(
  url: string,
  options: RequestInit,
  timeoutMs = REQUEST_TIMEOUT_MS,
): Promise<Response> {
  const externalSignal = options.signal;
  const timeoutController = new AbortController();
  const timer = setTimeout(() => timeoutController.abort(), timeoutMs);
  let signal: AbortSignal | undefined;
  if (externalSignal) {
    const combined = new AbortController();
    const abort = () => combined.abort();
    if (externalSignal.aborted) combined.abort();
    else externalSignal.addEventListener("abort", abort, { once: true });
    timeoutController.signal.addEventListener("abort", abort, { once: true });
    signal = combined.signal;
  } else {
    signal = timeoutController.signal;
  }
  try {
    return await fetch(url, { ...options, signal });
  } finally {
    clearTimeout(timer);
  }
}

type Account = {
  isAdmin: boolean;
  family: string;
  username: string | null;
  dailyLimit: number;
  maxOutputTokens: number;
  usedTokens: number;
};

async function loadAccount(userId: string): Promise<Account | null> {
  if (!supabaseAdmin) return null;

  const { data: profile } = await supabaseAdmin
    .from("profiles")
    .select("role, username")
    .eq("id", userId)
    .maybeSingle();

  const isAdmin = /admin/i.test(String(profile?.role || ""));

  const { data: family } = await supabaseAdmin.rpc("ai_membership_family", { p_user_id: userId });
  const effectiveFamily = (family as string) || "free";

  const { data: limitRow } = await supabaseAdmin
    .from("ai_membership_limits")
    .select("daily_token_limit, max_output_tokens")
    .eq("membership", effectiveFamily)
    .maybeSingle();

  const today = new Date().toISOString().slice(0, 10);
  const { data: usageRow } = await supabaseAdmin
    .from("ai_usage_daily")
    .select("input_tokens, output_tokens")
    .eq("user_id", userId)
    .eq("usage_date", today)
    .maybeSingle();

  return {
    isAdmin,
    family: effectiveFamily,
    username: profile?.username || null,
    dailyLimit: limitRow?.daily_token_limit ?? 20000,
    maxOutputTokens: limitRow?.max_output_tokens ?? 2048,
    usedTokens: (usageRow?.input_tokens ?? 0) + (usageRow?.output_tokens ?? 0),
  };
}

function estimateTokens(text: string): number {
  return Math.ceil((text || "").length / 4);
}

async function logUsage(userId: string, inputTokens: number, outputTokens: number) {
  if (!supabaseAdmin || !userId) return;
  try {
    await supabaseAdmin.rpc("ai_usage_bump", {
      p_user_id: userId,
      p_input_tokens: Math.max(0, Math.round(inputTokens)),
      p_output_tokens: Math.max(0, Math.round(outputTokens)),
    });
  } catch (err) {
    console.error("[ai] usage log failed:", (err as Error)?.message);
  }
}

async function sbListTables(token: string, projectRef: string): Promise<string> {
  const res = await fetchWithTimeout(
    `https://api.supabase.com/v1/projects/${projectRef}/database/tables`,
    { headers: { "Authorization": `Bearer ${token}`, "Accept": "application/json" } },
    MCP_TIMEOUT_MS,
  );
  if (!res.ok) throw new Error(`list_tables ${res.status}`);
  const data = await res.json();
  if (!Array.isArray(data)) return JSON.stringify(data).slice(0, 6000);
  return data
    .filter((t: any) => t.schema !== "pg_catalog" && t.schema !== "information_schema")
    .map((t: any) => `${t.schema}.${t.name}`)
    .join("\n")
    .slice(0, 6000);
}

async function sbExecuteSql(token: string, projectRef: string, query: string): Promise<string> {
  const res = await fetchWithTimeout(
    `https://api.supabase.com/v1/projects/${projectRef}/database/query`,
    {
      method: "POST",
      headers: { "Authorization": `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ query }),
    },
    MCP_TIMEOUT_MS,
  );
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`execute_sql ${res.status}: ${txt.slice(0, 200)}`);
  }
  const data = await res.json();
  return JSON.stringify(data).slice(0, 6000);
}

type McpTool = "list_tables" | "execute_sql";

function detectMcpIntent(message: string): { tool: McpTool; sql?: string } | null {
  const sqlMatch = message.match(/```sql([\s\S]+?)```|`(SELECT[^`]+)`/i);
  if (sqlMatch) {
    const sql = (sqlMatch[1] || sqlMatch[2] || "").trim();
    if (sql) return { tool: "execute_sql", sql };
  }
  if (
    /\b(how many|count|total|show me all|get all|find all|list all)\b.{0,80}\b(row|record|user|entry|entries|item)s?\b/i.test(message) ||
    /\b(what('s| is| are) in|contents? of|schema of|structure of)\b.{0,60}\b(table|database|db)\b/i.test(message) ||
    /\bselect\b.{0,80}\bfrom\b/i.test(message)
  ) {
    const tableMatch = message.match(/\b(?:from|table|in)\s+[`"']?(\w+)[`"']?/i);
    if (tableMatch) {
      const table = tableMatch[1].replace(/[^\w]/g, "");
      return { tool: "execute_sql", sql: `SELECT * FROM ${table} LIMIT 20` };
    }
    return { tool: "list_tables" };
  }
  if (/\b(list|show|what).{0,40}\b(tables?|schema|relations?)\b/i.test(message)) {
    return { tool: "list_tables" };
  }
  return null;
}

async function runMcpTool(
  creds: { access_token: string; project_ref?: string },
  intent: { tool: McpTool; sql?: string },
  emit: (name: string, status: "running" | "done", detail?: { code?: string; output?: string }) => void,
): Promise<string | null> {
  const ref = creds.project_ref?.trim() || Deno.env.get("SB_PROJECT_REF") || "wiswfpfsjiowtrdyqpxy";
  const code = intent.tool === "list_tables" ? "list_tables()" : (intent.sql || "").trim();
  emit(intent.tool, "running", { code });
  try {
    let result: string;
    if (intent.tool === "list_tables") {
      result = await sbListTables(creds.access_token, ref);
    } else {
      const sql = (intent.sql || "").trim();
      if (!/^\s*SELECT\b/i.test(sql)) {
        const err = "[Tool error: only SELECT queries are allowed]";
        emit(intent.tool, "done", { code, output: err });
        return err;
      }
      result = await sbExecuteSql(creds.access_token, ref, sql);
    }
    emit(intent.tool, "done", { code, output: result.slice(0, 2000) });
    return result;
  } catch (err: any) {
    const msg = "[Tool error: " + (err?.message || String(err)) + "]";
    emit(intent.tool, "done", { code, output: msg });
    console.error("[tool]", err?.message || err);
    return null;
  }
}

type Topic =
  | "coding" | "math" | "science" | "reasoning" | "research"
  | "writing" | "creative" | "translation" | "vision" | "general";

function hasAny(text: string, terms: string[]): boolean {
  const lo = text.toLowerCase();
  return terms.some((t) => lo.includes(t));
}

function detectTopic(message: string, msgs: any[], hasImage: boolean): Topic {
  if (hasImage) return "vision";
  const ctx = [message, ...msgs.slice(-6).map((m) => String(m.content || ""))].join("\n").toLowerCase();
  if (hasAny(ctx, ["code","coding","program","programming","javascript","typescript","python","rust","golang","java","c++","c#","html","css","react","next.js","nextjs","node.js","nodejs","deno","supabase","postgres","postgresql","sql","api","sdk","function","class ","variable","debug","bug","error","stack trace","exception","compile","compiler","runtime","repository","repo","github","git","docker","kubernetes","json","yaml","regex","refactor","algorithm","database","sql query","edge function","frontend","backend","full stack","software","website","app"])) return "coding";
  if (hasAny(ctx, ["translate","translation","in spanish","in french","in german","in japanese","in chinese","in korean","in italian","in portuguese"])) return "translation";
  if (hasAny(ctx, ["math","mathematics","equation","solve for","calculate","algebra","geometry","calculus","derivative","integral","matrix","probability","statistics","theorem","number theory"])) return "math";
  if (hasAny(ctx, ["physics","chemistry","biology","science","quantum","relativity","thermodynamics","molecule","chemical","genetics","evolution","astronomy","neuroscience"])) return "science";
  if (hasAny(ctx, ["research","compare","comparison","pros and cons","tradeoffs","deep dive","investigate","analyze","analysis","evaluate","benchmark","which is better"])) return "research";
  if (hasAny(ctx, ["prove","reason","reasoning","logic","logical","puzzle","riddle","deduce","step by step","think through"])) return "reasoning";
  if (hasAny(ctx, ["write","rewrite","edit this","proofread","grammar","email","cover letter","resume","documentation","blog post"])) return "writing";
  if (hasAny(ctx, ["story","poem","poetry","fiction","character","brainstorm","creative","imagine","script","dialogue","lyrics"])) return "creative";
  return "general";
}

function pickTemp(_msg: string, topic: Topic): number {
  const map: Record<Topic, number> = {
    coding: 0.2, math: 0.1, science: 0.25, reasoning: 0.2, research: 0.3,
    translation: 0.3, writing: 0.65, creative: 0.9, vision: 0.35, general: 0.7,
  };
  return map[topic];
}

const MODELS: Record<Topic, string[]> = {
  coding:      ["qwen/qwen3-coder:free","nvidia/nemotron-3-ultra-550b-a55b:free","openai/gpt-oss-120b:free","deepseek/deepseek-r1:free","qwen/qwen3-235b-a22b-2507:free","minimax/minimax-m3:free","meta-llama/llama-3.3-70b-instruct:free","openrouter/free"],
  math:        ["openai/gpt-oss-120b:free","deepseek/deepseek-r1:free","nvidia/nemotron-3-ultra-550b-a55b:free","qwen/qwen3-235b-a22b-2507:free","minimax/minimax-m3:free","openrouter/free"],
  science:     ["deepseek/deepseek-r1:free","nvidia/nemotron-3-ultra-550b-a55b:free","openai/gpt-oss-120b:free","qwen/qwen3-235b-a22b-2507:free","minimax/minimax-m3:free","openrouter/free"],
  reasoning:   ["deepseek/deepseek-r1:free","openai/gpt-oss-120b:free","nvidia/nemotron-3-ultra-550b-a55b:free","qwen/qwen3-235b-a22b-2507:free","minimax/minimax-m3:free","openrouter/free"],
  research:    ["nvidia/nemotron-3-ultra-550b-a55b:free","deepseek/deepseek-r1:free","openai/gpt-oss-120b:free","qwen/qwen3-235b-a22b-2507:free","minimax/minimax-m3:free","openrouter/free"],
  writing:     ["qwen/qwen3-235b-a22b-2507:free","minimax/minimax-m3:free","meta-llama/llama-3.3-70b-instruct:free","openai/gpt-oss-120b:free","openrouter/free"],
  creative:    ["minimax/minimax-m3:free","qwen/qwen3-235b-a22b-2507:free","meta-llama/llama-3.3-70b-instruct:free","openai/gpt-oss-120b:free","openrouter/free"],
  translation: ["qwen/qwen3-235b-a22b-2507:free","minimax/minimax-m3:free","meta-llama/llama-3.3-70b-instruct:free","openrouter/free"],
  vision:      ["minimax/minimax-m3:free","openrouter/free"],
  general:     ["qwen/qwen3-235b-a22b-2507:free","minimax/minimax-m3:free","nvidia/nemotron-3-ultra-550b-a55b:free","openai/gpt-oss-120b:free","meta-llama/llama-3.3-70b-instruct:free","deepseek/deepseek-r1:free","openrouter/free"],
};

const RACE_SIZE: Record<Topic, number> = {
  coding: 4, math: 3, science: 3, reasoning: 3, research: 3,
  writing: 3, creative: 3, translation: 3, vision: 2, general: 4,
};

type Kind = "image" | "audio" | "document" | "code" | "unknown";

function detectKind(mime: string, name: string): Kind {
  const m = mime.toLowerCase(), n = name.toLowerCase();
  if (m.startsWith("image/")) return "image";
  if (m.startsWith("audio/") || m.startsWith("video/")) return "audio";
  if (/pdf|word|document|text\/plain|markdown/.test(m) || /\.(pdf|doc|docx|txt|md|rtf)$/i.test(n)) return "document";
  const codeExts = ["py","js","ts","tsx","jsx","cpp","c","h","java","go","rs","rb","php","swift","sh","sql","html","css","json","yaml","yml","toml","xml","vue","svelte","kt","dart"];
  if (codeExts.some((e) => n.endsWith("." + e))) return "code";
  return "unknown";
}

function buildImageContent(text: string, b64: string, mime: string): any[] {
  return [
    { type: "image_url", image_url: { url: `data:${mime || "image/jpeg"};base64,${b64}`, detail: "high" } },
    { type: "text", text: text || "Analyze this image carefully." },
  ];
}

function decodeBase64Text(b64: string): string {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

async function transcribeAudio(key: string, b64: string, mime: string): Promise<string> {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const ext = mime.split("/")[1]?.split(";")[0] || "mp3";
  const form = new FormData();
  form.append("file", new Blob([bytes], { type: mime }), `audio.${ext}`);
  form.append("model", "whisper-large-v3-turbo");
  form.append("response_format", "json");
  const res = await fetchWithTimeout(
    "https://api.groq.com/openai/v1/audio/transcriptions",
    { method: "POST", headers: { Authorization: `Bearer ${key}` }, body: form },
    60_000,
  );
  const txt = await res.text();
  if (!res.ok) throw new Error(`Whisper ${res.status}: ${txt}`);
  return JSON.parse(txt)?.text?.trim() ?? "";
}

function parseReasoning(delta: any): string {
  return delta?.reasoning ?? delta?.reasoning_content ?? delta?.reasoning_details?.map((x: any) => x?.text || "").join("") ?? "";
}

function parseSSEPayload(line: string): any | null {
  if (!line.startsWith("data:")) return null;
  const payload = line.slice(5).trim();
  if (!payload || payload === "[DONE]") return null;
  try { return JSON.parse(payload); } catch { return null; }
}

type WinnerStream = {
  index: number; model: string;
  reader: ReadableStreamDefaultReader<Uint8Array>;
  decoder: TextDecoder; buffer: string;
  bufferedEvents: any[]; firstTextSeen: boolean;
};

type UsageTotals = { input: number; output: number };

async function raceOpenRouter(
  key: string, sys: string, msgs: any[],
  b64: string | undefined, mime: string | undefined,
  topic: Topic, maxTok: number, temp: number,
  webSearch = false, forceWeb = false, timeoutMs = REQUEST_TIMEOUT_MS,
): Promise<{ winner: WinnerStream } | { winner: null }> {
  const ranked = uniqueModels(MODELS[topic]);
  // Searching is billable per tool call, so do not race several search-enabled
  // models in parallel and accidentally pay for duplicate searches.
  const candidates = webSearch
    // This model is confirmed live in current project logs. The former hardcoded
    // openai/gpt-oss-120b:free route now returns HTTP 404, so every !web/!search
    // request failed before it could use the search tool. Search-enabled calls
    // stay single-model to avoid duplicate billable web searches.
    ? uniqueModels(["nvidia/nemotron-3-ultra-550b-a55b:free", ...ranked]).slice(0, 1)
    : ranked.slice(0, RACE_SIZE[topic]);
  if (!candidates.length) return { winner: null };

  const built = [
    { role: "system", content: sys },
    ...msgs.map((m: any, i: number) => {
      if (m.role === "user" && b64 && i === msgs.length - 1)
        return { role: "user", content: buildImageContent(String(m.content || ""), b64, mime || "image/jpeg") };
      return { role: m.role, content: String(m.content || "") };
    }),
  ];

  console.log(`[ai] race topic=${topic} models=${candidates.join(",")}`);
  const controllers = candidates.map(() => new AbortController());

  let winnerResolve: ((w: WinnerStream) => void) | null = null;
  let winnerReject:  ((e: Error) => void) | null = null;
  const winnerPromise = new Promise<WinnerStream>((res, rej) => { winnerResolve = res; winnerReject = rej; });
  let active = candidates.length, raceFinished = false;

  const runCandidate = async (model: string, index: number) => {
    try {
      const requestBody: Record<string, unknown> = {
        model, messages: built, max_tokens: maxTok, temperature: temp,
        stream: true, reasoning: { enabled: true }, usage: { include: true },
        provider: { sort: "latency" },
      };
      if (webSearch) {
        requestBody.tools = [{ type: "openrouter:web_search", parameters: { max_results: 5, max_total_results: 10, max_uses: 2 } }];
        requestBody.max_tool_calls = 4;
        requestBody.tool_choice = forceWeb ? "required" : "auto";
      }
      const response = await fetchWithTimeout(OPENROUTER_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${key}`, "HTTP-Referer": OPENROUTER_REFERER, "X-Title": "360 AI" },
        body: JSON.stringify(requestBody),
        signal: controllers[index].signal,
      }, timeoutMs);

      if (!response.ok || !response.body) throw new Error(`${model} HTTP ${response.status}`);

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let acc = "";
      const bufferedEvents: any[] = [];

      const claim = () => {
        if (raceFinished) return;
        raceFinished = true;
        winnerResolve?.({ index, model, reader, decoder, buffer, bufferedEvents, firstTextSeen: true });
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";
        let sawReasoningInChunk = false;
        for (const line of lines) {
          const evt = parseSSEPayload(line);
          if (!evt) continue;
          const delta = evt.choices?.[0]?.delta;
          if (!delta) continue;
          const reasoning = parseReasoning(delta);
          if (reasoning) {
            // Expose a user-facing progress update, not private reasoning text.
            if (!bufferedEvents.some((event) => event.type === "status")) {
              bufferedEvents.push({ type: "status", message: "Working through the request…" });
            }
            sawReasoningInChunk = true;
          }
          const content = delta.content;
          if (typeof content === "string" && content.length > 0) {
            bufferedEvents.push({ type: "text", delta: content });
            acc += content;
            if (acc.length >= GUARD_PROBE_CHARS && isGuardOutput(acc)) {
              throw new Error(`${model} returned classifier output`);
            }
          }
        }

        // Do not wait for 40 answer characters before selecting the stream.
        // The winning model's reasoning can now reach the client as it arrives.
        if (sawReasoningInChunk || acc.length >= GUARD_PROBE_CHARS) {
          if (isGuardOutput(acc)) throw new Error(`${model} returned classifier output`);
          claim();
          return;
        }
      }
      if (acc.trim()) {
        if (isGuardOutput(acc)) throw new Error(`${model} returned classifier output`);
        claim();
        return;
      }
      throw new Error(`${model} returned no text`);
    } catch (err: any) {
      if (err?.name !== "AbortError") console.error(`[ai] ${model}:`, err?.message || err);
    } finally {
      active--;
      if (active === 0 && !raceFinished) { raceFinished = true; winnerReject?.(new Error("All race candidates failed")); }
    }
  };

  for (let i = 0; i < candidates.length; i++) runCandidate(candidates[i], i).catch(() => {});

  try {
    const winner = await winnerPromise;
    for (let i = 0; i < controllers.length; i++) if (i !== winner.index) controllers[i].abort();
    console.log(`[ai] WINNER ${winner.model}`);
    return { winner };
  } catch {
    for (const c of controllers) c.abort();
    return { winner: null };
  }
}

async function continueWinnerStream(
  winner: WinnerStream,
  controller: ReadableStreamDefaultController<Uint8Array>,
  topic: Topic,
  usage: UsageTotals,
): Promise<boolean> {
  let sawText = false, sawThinking = false;
  let textValidated = false;
  let pendingText = "";
  let guardRejected = false;
  let progressSent = false;

  const emitText = (delta: string) => {
    if (!delta || guardRejected) return;
    if (textValidated) {
      controller.enqueue(sseLine({ type: "text", delta }));
      return;
    }
    pendingText += delta;
    if (pendingText.length < GUARD_PROBE_CHARS) return;
    if (isGuardOutput(pendingText)) {
      guardRejected = true;
      return;
    }
    textValidated = true;
    controller.enqueue(sseLine({ type: "text", delta: pendingText }));
    pendingText = "";
  };

  for (const event of winner.bufferedEvents) {
    if (guardRejected) break;
    if (event.type === "status") {
      progressSent = true;
      controller.enqueue(sseLine(event));
    } else if (event.type === "thinking") {
      sawThinking = true;
      if (!progressSent) {
        controller.enqueue(sseLine({ type: "status", message: "Working through the request…" }));
        progressSent = true;
      }
    } else if (event.type === "text") {
      sawText = true;
      emitText(event.delta);
    }
  }
  if (guardRejected) {
    await winner.reader.cancel().catch(() => {});
    return false;
  }

  while (true) {
    const { done, value } = await winner.reader.read();
    if (done) break;
    winner.buffer += winner.decoder.decode(value, { stream: true });
    const lines = winner.buffer.split("\n");
    winner.buffer = lines.pop() || "";
    for (const line of lines) {
      const evt = parseSSEPayload(line);
      if (!evt) continue;
      if (evt.usage) {
        usage.input = evt.usage.prompt_tokens ?? usage.input;
        usage.output = evt.usage.completion_tokens ?? usage.output;
      }
      const delta = evt.choices?.[0]?.delta;
      if (!delta) continue;
      const r = parseReasoning(delta);
      if (r) {
        sawThinking = true;
        if (!progressSent) {
          controller.enqueue(sseLine({ type: "status", message: "Working through the request…" }));
          progressSent = true;
        }
      }
      if (typeof delta.content === "string" && delta.content.length) {
        sawText = true;
        emitText(delta.content);
        if (guardRejected) break;
      }
    }
    if (guardRejected) {
      await winner.reader.cancel().catch(() => {});
      return false;
    }
  }

  if (!sawText) return false;
  if (!textValidated && pendingText) {
    if (isGuardOutput(pendingText)) return false;
    controller.enqueue(sseLine({ type: "text", delta: pendingText }));
  }
  controller.enqueue(sseLine({ type: "done", model: `openrouter:${winner.model}`, topic, reasoning: sawThinking }));
  return true;
}

async function callExplicitModel(
  key: string, model: string, sys: string, msgs: any[],
  b64: string | undefined, mime: string | undefined,
  maxTok: number, temp: number,
  controller: ReadableStreamDefaultController<Uint8Array>,
  usage: UsageTotals,
  webSearch = false,
  forceWeb = false,
  timeoutMs = REQUEST_TIMEOUT_MS,
): Promise<boolean> {
  const built = [
    { role: "system", content: sys },
    ...msgs.map((m: any, i: number) => {
      if (m.role === "user" && b64 && i === msgs.length - 1)
        return { role: "user", content: buildImageContent(String(m.content || ""), b64, mime || "image/jpeg") };
      return { role: m.role, content: String(m.content || "") };
    }),
  ];

  try {
    const requestBody: Record<string, unknown> = {
      model, messages: built, max_tokens: maxTok, temperature: temp,
      stream: true, usage: { include: true }, provider: { sort: "latency" },
    };
    if (webSearch) {
      requestBody.tools = [{ type: "openrouter:web_search", parameters: { max_results: 5, max_total_results: 10, max_uses: 2 } }];
      requestBody.max_tool_calls = 4;
      requestBody.tool_choice = forceWeb ? "required" : "auto";
    }
    const response = await fetchWithTimeout(OPENROUTER_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": `Bearer ${key}`, "HTTP-Referer": OPENROUTER_REFERER, "X-Title": "360 AI" },
      body: JSON.stringify(requestBody),
    }, timeoutMs);

    if (!response.ok || !response.body) {
      console.error(`[ai] explicit model ${model} HTTP ${response.status}`);
      return false;
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let sawText = false, sawThinking = false;
    let acc = "";
    let pendingText = "";
    let textValidated = false;
    let progressSent = false;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";
      for (const line of lines) {
        const evt = parseSSEPayload(line);
        if (!evt) continue;
        if (evt.usage) {
          usage.input = evt.usage.prompt_tokens ?? usage.input;
          usage.output = evt.usage.completion_tokens ?? usage.output;
        }
        const delta = evt.choices?.[0]?.delta;
        if (!delta) continue;
        const r = parseReasoning(delta);
        if (r) {
          sawThinking = true;
          if (!progressSent) {
            controller.enqueue(sseLine({ type: "status", message: "Working through the request…" }));
            progressSent = true;
          }
        }
        if (typeof delta.content === "string" && delta.content.length) {
          sawText = true;
          if (textValidated) {
            controller.enqueue(sseLine({ type: "text", delta: delta.content }));
          } else {
            acc += delta.content;
            pendingText += delta.content;
            if (acc.length >= GUARD_PROBE_CHARS) {
              if (isGuardOutput(acc)) return false;
              textValidated = true;
              controller.enqueue(sseLine({ type: "text", delta: pendingText }));
              pendingText = "";
            }
          }
        }
      }
    }

    if (!sawText) return false;
    if (!textValidated && pendingText) {
      if (isGuardOutput(acc)) return false;
      controller.enqueue(sseLine({ type: "text", delta: pendingText }));
    }
    controller.enqueue(sseLine({ type: "done", model: `openrouter:${model}`, reasoning: sawThinking }));
    return true;
  } catch (err: any) {
    console.error(`[ai] explicit model ${model}:`, err?.message || err);
    return false;
  }
}

async function callGr(key: string, msgs: any[], sys: string, b64?: string, mime?: string, maxTok = 8192, temp = 0.7, signal?: AbortSignal): Promise<string> {
  const model = b64 ? "qwen/qwen3.8-27b" : "openai/gpt-oss-120b";
  const built = [
    { role: "system", content: sys },
    ...msgs.map((m: any, i: number, a: any[]) => {
      if (m.role === "user" && b64 && i === a.length - 1)
        return { role: "user", content: [{ type: "image_url", image_url: { url: `data:${mime || "image/jpeg"};base64,${b64}` } }, { type: "text", text: String(m.content || "") }] };
      return m;
    }),
  ];
  const res = await fetchWithTimeout("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Authorization": `Bearer ${key}` },
    body: JSON.stringify({ model, messages: built, max_tokens: maxTok, temperature: temp, stream: false }),
    signal,
  });
  const txt = await res.text();
  if (!res.ok) throw new Error(`Gr ${res.status}`);
  return JSON.parse(txt)?.choices?.[0]?.message?.content?.trim() ?? "";
}

async function raceFallback(
  keys: { gr?: string },
  msgs: any[], sys: string,
  b64: string | undefined, mime: string | undefined,
  maxTok: number, temp: number,
): Promise<{ text: string; model: string } | null> {
  const providers: { name: string; run: (s: AbortSignal) => Promise<string> }[] = [];
  if (keys.gr) providers.push({ name: b64 ? "groq:qwen3.8-27b" : "groq:gpt-oss-120b", run: (s) => callGr(keys.gr!, msgs, sys, b64, mime, maxTok, temp, s) });
  if (!providers.length) return null;
  const rcs = providers.map(() => new AbortController());
  let resolved = false;
  return new Promise((resolve) => {
    let remaining = providers.length;
    providers.forEach((p, i) => {
      p.run(rcs[i].signal)
        .then((text) => { if (resolved || !text?.trim() || isGuardOutput(text)) return; resolved = true; for (let j = 0; j < rcs.length; j++) if (j !== i) rcs[j].abort(); resolve({ text: text.trim(), model: p.name }); })
        .catch(() => {})
        .finally(() => { remaining--; if (remaining === 0 && !resolved) { resolved = true; resolve(null); } });
    });
  });
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });

  const reqCtrl = new AbortController();
  req.signal.addEventListener("abort", () => reqCtrl.abort(), { once: true });

  try {
    const declaredLength = Number(req.headers.get("content-length") || "0");
    if (Number.isFinite(declaredLength) && declaredLength > 14 * 1024 * 1024) {
      return jsonResponse({ error: "Request too large. Keep AI requests under 14 MB." }, 413);
    }

    const body = await req.json();
    const authHeader = req.headers.get("authorization") || "";
    const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
    const bearerToken = bearerMatch?.[1]?.trim() || "";
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || "";
    let authenticatedUserId: string | null = null;

    if (bearerToken && bearerToken !== anonKey) {
      let isAnonToken = false;
      try {
        const payload = JSON.parse(atob(bearerToken.split(".")[1] || ""));
        isAnonToken = payload?.role === "anon";
      } catch (_) {}
      if (!isAnonToken) {
        if (!supabaseAdmin) {
          return jsonResponse({ error: "Authentication service unavailable." }, 503);
        }
        const { data: authData, error: authError } = await supabaseAdmin.auth.getUser(bearerToken);
        if (authError || !authData?.user?.id) {
          return jsonResponse({ error: "Invalid or expired session." }, 401);
        }
        authenticatedUserId = authData.user.id;
      }
    }

    const { message, memory = [] } = body;
    const bangResult = typeof message === "string" ? parseBangs(message) : {
      message: "", names: [], directives: [], webSearch: false, forceWeb: false,
    };
    const effectiveMessage = bangResult.message || String(message || "").trim();
    // Bang directives can trigger slower tool-backed searches or deeper reasoning.
    // Give those requests more time without slowing ordinary prompts.
    const requestTimeoutMs = bangResult.names.length ? BANG_REQUEST_TIMEOUT_MS : REQUEST_TIMEOUT_MS;
    const webSearch = bangResult.webSearch || detectWebIntent(effectiveMessage);
    const upload = body.file ?? body.image ?? null;
    if (upload?.base64 != null &&
        (typeof upload.base64 !== "string" || upload.base64.length > 12 * 1024 * 1024)) {
      return jsonResponse({ error: "File too large. AI attachments must be 9 MB or smaller." }, 413);
    }
    const userId: string | null = authenticatedUserId; // Never trust a caller-supplied userId.
    const requestedModel: string = String(body.model || "").trim();
    const useExplicitModel = !!requestedModel && requestedModel.toLowerCase() !== "default";

    if (typeof message !== "string" || !message.trim()) {
      return new Response(JSON.stringify({ reply: "Empty message" }), { headers: { ...CORS, "Content-Type": "application/json" } });
    }
    if (message.length > 30_000) {
      return jsonResponse({ error: "Message is too long. Please shorten it and try again." }, 413);
    }

    let account: Account | null = null;
    if (userId) {
      account = await loadAccount(userId).catch((err) => {
        console.error("[ai] loadAccount:", err?.message);
        return null;
      });

      if (account && !account.isAdmin && account.dailyLimit >= 0 && account.usedTokens >= account.dailyLimit) {
        return jsonResponse({
          error: `Daily AI limit reached for the ${account.family} plan ` +
            `(${account.dailyLimit.toLocaleString()} tokens/day). Resets at 00:00 UTC.`,
          code: "LIMIT_REACHED",
          usedTokens: account.usedTokens,
          dailyLimit: account.dailyLimit,
          membership: account.family,
        }, 429);
      }
    }

    const mcpCreds: Record<string, any> = body.mcp_creds ?? {};
    const sbCreds = mcpCreds.supabase?.access_token
      ? { access_token: mcpCreds.supabase.access_token, project_ref: mcpCreds.supabase.project_ref }
      : null;

    const keys = {
      or: Deno.env.get("OPENROUTER_API_KEY") || undefined,
      gr: Deno.env.get("GROQ_API_KEY")       || undefined,
    };

    const SYSTEM = buildSystemPrompt(sbCreds, account, bangResult.directives, webSearch);

    const msgs: any[] = [];
    if (Array.isArray(memory)) {
      for (const m of memory) {
        if (m.role === "system" || (m.role !== "user" && m.role !== "assistant")) continue;
        msgs.push({ role: m.role, content: String(m.content ?? "") });
      }
    }
    msgs.push({ role: "user", content: effectiveMessage });
    const trimmed = trimMsgs(msgs);

    const hasUpload = !!upload?.base64;
    const kind = hasUpload ? detectKind(upload.mimeType || "", upload.fileName || "") : null;
    const filename = upload?.fileName || "file";

    let effectiveMsgs = trimmed;
    let b64: string | undefined;
    let mime: string | undefined;

    if (kind === "audio" && keys.gr) {
      let transcript = "";
      try { transcript = await transcribeAudio(keys.gr, upload.base64, upload.mimeType || "audio/mp3"); }
      catch (e: any) { console.error("[ai] Whisper:", e?.message); }
      effectiveMsgs = [...trimmed.slice(0, -1), { role: "user", content: `User uploaded "${filename}" and asked: "${effectiveMessage}"\n\nTranscript:\n${transcript}\n\nAnswer using the transcript.` }];
    } else if (kind === "image") {
      b64 = upload.base64; mime = upload.mimeType || "image/jpeg";
    } else if (hasUpload && (kind === "document" || kind === "code" || kind === "unknown")) {
      try {
        const fileText = decodeBase64Text(upload.base64);
        effectiveMsgs = [...trimmed.slice(0, -1), { role: "user", content: `File "${filename}":\n\`\`\`\n${fileText.slice(0, MAX_FILE_CHARS)}\n\`\`\`\n\nUser: ${effectiveMessage}` }];
      } catch (e) { console.error("[ai] file decode:", e); }
    }

    const topic       = detectTopic(effectiveMessage, effectiveMsgs, kind === "image");
    const temperature = pickTemp(effectiveMessage, topic);
    const capOutput   = account && !account.isAdmin ? account.maxOutputTokens : undefined;
    let maxTokens   = (topic === "reasoning" || topic === "math" || topic === "science") ? 8192 : 4096;
    if (capOutput) maxTokens = Math.min(maxTokens, capOutput);
    console.log(`[ai] topic=${topic} mcp=${!!sbCreds} model=${useExplicitModel ? requestedModel : "auto"} admin=${account?.isAdmin ?? false}`);

    const usage: UsageTotals = { input: 0, output: 0 };

    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        let closed = false;
        try { controller.enqueue(new TextEncoder().encode(`: stream-open ${Date.now()}\n\n`)); } catch (_) {}
        controller.enqueue(sseLine({
          type: "status",
          message: webSearch ? "Preparing live web search…" : "Connecting to a model…",
        }));
        const heartbeat = setInterval(() => {
          if (closed) return;
          try { controller.enqueue(new TextEncoder().encode(`: keep-alive ${Date.now()}\n\n`)); } catch (_) {}
        }, HEARTBEAT_MS);

        const emit = (name: string, status: "running" | "done", detail?: { code?: string; output?: string }) =>
          controller.enqueue(sseLine({ type: "tool", name, status, code: detail?.code, output: detail?.output }));

        if (sbCreds && !reqCtrl.signal.aborted) {
          const intent = detectMcpIntent(effectiveMessage);
          if (intent) {
            const result = await runMcpTool(sbCreds, intent, emit).catch((err) => {
              console.error("[tool] runMcpTool:", err?.message); return null;
            });
            if (result) {
              const label = intent.tool === "list_tables" ? "Database tables" : "Query result";
              effectiveMsgs = [
                ...effectiveMsgs.slice(0, -1),
                { role: "user", content: effectiveMsgs[effectiveMsgs.length - 1].content + `\n\n[${label}:\n${result}]` },
              ];
            }
          }
        }

        let success = false;
        let claimed = false;

        async function tryOpenRouter(): Promise<boolean> {
          if (!keys.or || reqCtrl.signal.aborted) return false;
          try {
            if (useExplicitModel) {
              return await callExplicitModel(keys.or!, requestedModel, SYSTEM, effectiveMsgs, b64, mime, maxTokens, temperature, controller, usage, webSearch, bangResult.forceWeb, requestTimeoutMs);
            }
            const race = await raceOpenRouter(keys.or!, SYSTEM, effectiveMsgs, b64, mime, topic, maxTokens, temperature, webSearch, bangResult.forceWeb, requestTimeoutMs);
            if (!race.winner || claimed) return false;
            claimed = true;
            const ok = await continueWinnerStream(race.winner, controller, topic, usage);
            if (!ok) claimed = false;
            return ok;
          } catch (e: any) {
            console.error("[ai] openrouter path:", e?.message);
            return false;
          }
        }

        async function tryFallback(): Promise<boolean> {
          if (reqCtrl.signal.aborted) return false;
          try {
            const fb = await raceFallback(keys, effectiveMsgs, SYSTEM, b64, mime, maxTokens, temperature);
            if (!fb || claimed) return false;
            claimed = true;
            controller.enqueue(sseLine({ type: "text", delta: fb.text }));
            controller.enqueue(sseLine({ type: "done", model: fb.model, topic, reasoning: false }));
            if (!usage.output) usage.output = estimateTokens(fb.text);
            return true;
          } catch (e: any) {
            console.error("[ai] fallback:", e?.message);
            return false;
          }
        }

        let orOk = false, fbOk = false;
        if (webSearch) {
          // Do not let a faster non-search fallback beat the request that must
          // ground its answer in current sources.
          orOk = await tryOpenRouter();
          if (!orOk && !reqCtrl.signal.aborted) {
            controller.enqueue(sseLine({ type: "status", message: "Live search failed; trying a regular model without web access…" }));
            fbOk = await tryFallback();
          }
        } else {
          [orOk, fbOk] = await Promise.all([tryOpenRouter(), tryFallback()]);
        }
        success = orOk || fbOk;

        if (!success) controller.enqueue(sseLine({ type: "error", message: "All AI providers are temporarily unavailable." }));

        if (userId) {
          if (!usage.input) usage.input = estimateTokens(SYSTEM) + estimateTokens(JSON.stringify(effectiveMsgs));
          await logUsage(userId, usage.input, usage.output);
        }

        clearInterval(heartbeat);
        closed = true;
        controller.close();
      },
      cancel() { closed = true; reqCtrl.abort(); },
    });

    return new Response(stream, {
      headers: { ...CORS, "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", "Connection": "keep-alive", "X-Accel-Buffering": "no" },
    });
  } catch (err: any) {
    console.error("[ai] top-level:", err?.message);
    return new Response(JSON.stringify({ reply: "Server error.", error: err?.message }), {
      status: 500, headers: { ...CORS, "Content-Type": "application/json" },
    });
  }
});
