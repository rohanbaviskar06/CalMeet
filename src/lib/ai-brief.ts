/**
 * CalMeet AI Pre-Meeting Brief & Lead Qualification Engine
 *
 * Analyzes guest context, corporate email domain, booking notes, payment status,
 * and attribution metadata to synthesize an actionable pre-meeting brief + lead score.
 * Uses Gemini / OpenAI when API keys are configured, with a deterministic NLP fallback.
 */

export interface PreMeetingBriefInput {
  guestName: string;
  guestEmail: string;
  eventTitle: string;
  duration: number;
  notes?: string | null;
  requiresPayment?: boolean;
  price?: number | null;
  currency?: string;
  utmSource?: string | null;
  referer?: string | null;
}

export interface PreMeetingBrief {
  summary: string;
  intentTag:
    | "Paid Consultation"
    | "Sales / Demo"
    | "Partnership"
    | "Hiring"
    | "Support"
    | "Discovery";
  leadScore: number; // 0-100
  urgency: "High" | "Medium" | "Standard";
  companyDomain: string | null;
  suggestedAgenda: string[];
  generatedBy: "llm" | "heuristic";
}

const FREE_EMAIL_DOMAINS = new Set([
  "gmail.com",
  "yahoo.com",
  "outlook.com",
  "hotmail.com",
  "icloud.com",
  "proton.me",
  "protonmail.com",
  "live.com",
  "aol.com",
]);

function buildHeuristicBrief(input: PreMeetingBriefInput): PreMeetingBrief {
  const emailParts = (input.guestEmail || "").toLowerCase().trim().split("@");
  const domain = emailParts.length === 2 ? emailParts[1] : "";
  const isWorkEmail = Boolean(domain && !FREE_EMAIL_DOMAINS.has(domain));

  const combinedText = `${input.eventTitle} ${input.notes || ""}`.toLowerCase();

  // Intent classification
  let intentTag: PreMeetingBrief["intentTag"] = "Discovery";
  if (input.requiresPayment && (input.price || 0) > 0) {
    intentTag = "Paid Consultation";
  } else if (/demo|pricing|enterprise|trial|team|buy|quote|sales|crm/.test(combinedText)) {
    intentTag = "Sales / Demo";
  } else if (/partner|integration|collab|co-marketing|invest|yc|seed|vc/.test(combinedText)) {
    intentTag = "Partnership";
  } else if (/hire|interview|role|resume|candidate|career|job/.test(combinedText)) {
    intentTag = "Hiring";
  } else if (/bug|issue|help|support|broken|error|troubleshoot/.test(combinedText)) {
    intentTag = "Support";
  }

  // Lead score calculation (0 - 100)
  let score = 45;
  if (isWorkEmail) score += 20;
  if (input.requiresPayment && (input.price || 0) > 0) score += 20;
  if (input.notes && input.notes.trim().length >= 30) score += 10;
  if (/urgent|asap|this week|today|budget|decision|timeline|launch|ready/.test(combinedText)) {
    score += 10;
  }
  if (input.utmSource || input.referer) score += 5;
  score = Math.min(99, Math.max(25, score));

  const urgency: PreMeetingBrief["urgency"] =
    score >= 80 || /urgent|asap|today|immediately/.test(combinedText)
      ? "High"
      : score >= 60
      ? "Medium"
      : "Standard";

  const domainNote = isWorkEmail ? `from ${domain}` : "via personal email";
  const noteSnippet = input.notes?.trim()
    ? ` Stated goal: "${input.notes.trim().slice(0, 140)}${input.notes.trim().length > 140 ? "..." : ""}"`
    : " No pre-call notes provided.";

  const summary = `${input.guestName} (${domainNote}) booked ${input.eventTitle} (${input.duration}m) categorized as ${intentTag}.${noteSnippet}`;

  const suggestedAgenda: string[] = [
    `Confirm ${input.guestName}'s primary objective for ${input.eventTitle}`,
    intentTag === "Sales / Demo"
      ? "Qualify timeline, team size, and key integration requirements"
      : intentTag === "Paid Consultation"
      ? "Review paid consultation scope and deliver actionable recommendations"
      : "Align on deliverables, questions, and concrete next steps",
    "Agree on follow-up owner and timeline before wrapping up",
  ];

  return {
    summary,
    intentTag,
    leadScore: score,
    urgency,
    companyDomain: isWorkEmail ? domain : null,
    suggestedAgenda,
    generatedBy: "heuristic",
  };
}

/**
 * Generates a structured AI Pre-Meeting Brief for a newly booked meeting.
 * Uses Gemini API when GEMINI_API_KEY is present, otherwise returns fast heuristic analysis.
 */
export async function generatePreMeetingBrief(
  input: PreMeetingBriefInput
): Promise<PreMeetingBrief> {
  const baseline = buildHeuristicBrief(input);

  const geminiKey = process.env.GEMINI_API_KEY;
  if (!geminiKey || !input.notes || input.notes.trim().length < 10) {
    return baseline;
  }

  try {
    const prompt = `Analyze this upcoming meeting booking and return strict JSON with keys: summary (1 concise sentence), intentTag (one of: Paid Consultation, Sales / Demo, Partnership, Hiring, Support, Discovery), leadScore (integer 0-100), urgency (High, Medium, or Standard), suggestedAgenda (array of 3 short action bullets).
Guest: ${input.guestName} (${input.guestEmail})
Event: ${input.eventTitle} (${input.duration} min)
Paid: ${input.requiresPayment ? `${input.currency || "INR"} ${input.price}` : "Free"}
Notes: ${input.notes}`;

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${geminiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            responseMimeType: "application/json",
            temperature: 0.2,
          },
        }),
        signal: AbortSignal.timeout(3500),
      }
    );

    if (!res.ok) return baseline;
    const json = await res.json();
    const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) return baseline;

    const parsed = JSON.parse(rawText);
    return {
      summary: typeof parsed.summary === "string" ? parsed.summary : baseline.summary,
      intentTag: parsed.intentTag || baseline.intentTag,
      leadScore:
        typeof parsed.leadScore === "number"
          ? Math.min(100, Math.max(0, Math.round(parsed.leadScore)))
          : baseline.leadScore,
      urgency: parsed.urgency || baseline.urgency,
      companyDomain: baseline.companyDomain,
      suggestedAgenda: Array.isArray(parsed.suggestedAgenda)
        ? parsed.suggestedAgenda.slice(0, 3).map(String)
        : baseline.suggestedAgenda,
      generatedBy: "llm",
    };
  } catch {
    return baseline;
  }
}

export function parseAiBrief(raw?: string | null): PreMeetingBrief | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as PreMeetingBrief;
  } catch {
    return null;
  }
}
