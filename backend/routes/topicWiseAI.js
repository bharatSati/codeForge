const { generateAnalysis } = require("../services/aiAnalysis");
const { TOPICS } = require("../config/analysis");

/**
 * Turn the route's nested topic counters into a compact, AI-friendly summary.
 * This is data aggregation only; all conclusions come from the model.
 */
function summariseTopicData(data) {
    const { verdict, verdictArray = [], verdictTopicWise = [], userProfileData = {} } = data;

    const overall = verdictArray.map((entry, index) => {
        const submissions = Number(entry?.verdictCount) || 0;
        const passed = Number(entry?.totalPassedTestCases) || 0;
        return {
            verdict: verdict[index],
            submissions,
            avgPassedTestCases: submissions ? Number((passed / submissions).toFixed(2)) : 0,
        };
    });

    const totalSubmissions = overall.reduce((sum, entry) => sum + entry.submissions, 0);

    const topicSummary = TOPICS.map((topic, topicIndex) => {
        const row = verdictTopicWise[topicIndex] || [];
        let submissions = 0;
        let passed = 0;
        let dominantVerdict = null;
        let dominantCount = 0;

        row.forEach((entry, index) => {
            const count = Number(entry?.verdictCount) || 0;
            submissions += count;
            passed += Number(entry?.totalPassedTestCases) || 0;
            if (count > dominantCount) {
                dominantCount = count;
                dominantVerdict = verdict[index];
            }
        });

        return {
            topic,
            submissions,
            avgPassedTestCases: submissions ? Number((passed / submissions).toFixed(2)) : 0,
            dominantVerdict,
        };
    });

    return {
        user: userProfileData.user || "the user",
        currentRating: userProfileData.rating ?? null,
        maxRating: userProfileData.maxRating ?? null,
        totalSubmissions,
        overall,
        topicSummary,
    };
}

function buildPrompt(data) {
    const summary = summariseTopicData(data);

    return `Analyse this Codeforces player's RATED, NON-ACCEPTED submissions by TOPIC.

DATA SCOPE
- Only rated problems with a known rating are included.
- Only non-accepted submissions are counted (WA, TLE, MLE, CE, RE).
- A problem can belong to several topics, so topic totals can exceed the number of distinct submissions.
- "avgPassedTestCases" is the average number of tests passed before failing. A high value means the idea was close; a low value means the approach or rating was likely too ambitious.
- A topic with submissions = 0 has no evidence. Say that clearly and do not invent weaknesses for it.

PLAYER
${JSON.stringify({
    user: summary.user,
    currentRating: summary.currentRating,
    maxRating: summary.maxRating,
}, null, 2)}

OVERALL VERDICT TOTALS
Total non-accepted submissions: ${summary.totalSubmissions}
${JSON.stringify(summary.overall, null, 2)}

TOPIC-WISE DATA
${JSON.stringify(summary.topicSummary, null, 2)}

WHAT TO INFER
- The strongest and weakest topics, using relative comparisons rather than isolated numbers.
- Whether failures are late-stage (edge cases, constraints, implementation) or early-stage (wrong model, wrong approach, weak fundamentals).
- What the dominant verdict implies about the player's thinking and debugging habits in each topic.
- Which topics are high-effort/low-return and which are close to a breakthrough.
- The most useful topic and difficulty focus for the next practice block.

OUTPUT CONTRACT
Return ONE JSON object with exactly these keys:
{
  "overall": "Start with the player's actual handle followed by a comma, then a direct ~110-word assessment. Use exact counts or percentages from the data. Name the strongest topics, the weakest topics, and a concrete practice strategy. No praise, no filler.",
  "items": [
    { "topic": "implementation", "analysis": "~60-word analysis for this topic..." }
  ]
}

HARD RULES
- "items" must contain EXACTLY ${TOPICS.length} objects, one for every topic in the supplied data, in the same order.
- Use the exact lowercase topic names from the data.
- For a topic with submissions = 0, explicitly state that there are no non-accepted submissions for it and the data is insufficient.
- Do not repeat the raw table. Interpret it.
- Do not mention problems, techniques, or counts that are not implied by the supplied data.
- Use competitive-programming terminology.
- Return ONLY the JSON object. No markdown, no code fences, no extra text.`;
}

function splitResponse(raw) {
    if (Array.isArray(raw)) {
        return { overall: raw[0], items: raw[1] };
    }

    if (raw && typeof raw === "object") {
        return {
            overall: raw.overall ?? raw.summary ?? raw.assessment ?? raw[0],
            items: raw.items ?? raw.topics ?? raw.topicAnalysis ?? raw.analysis ?? raw[1],
        };
    }

    throw new Error("AI response was not a JSON object or array");
}

function normaliseTopicAnalysis(raw) {
    const { overall, items } = splitResponse(raw);

    if (typeof overall !== "string" || !overall.trim()) {
        throw new Error("AI response is missing the overall assessment");
    }

    // Accept either an array of items or an object keyed by topic, since some
    // models prefer maps even when asked for an array.
    const itemList = Array.isArray(items)
        ? items
        : items && typeof items === "object"
            ? Object.entries(items).map(([topic, value]) =>
                typeof value === "string" ? { topic, analysis: value } : { topic, ...value }
            )
            : [];

    if (!itemList.length) {
        throw new Error("AI response is missing the topic analysis array");
    }

    const canonicalTopics = new Map(TOPICS.map((topic) => [topic.toLowerCase(), topic]));
    const byTopic = new Map();

    for (const item of itemList) {
        if (!item || typeof item !== "object") continue;

        const rawTopic = String(item.topic ?? item.name ?? item.tag ?? "").trim().toLowerCase();
        const topic = canonicalTopics.get(rawTopic);
        if (!topic) continue;

        const analysis = String(item.analysis ?? item.text ?? item.summary ?? "").trim();
        if (analysis) byTopic.set(topic, analysis);
    }

    const normalisedItems = TOPICS.map((topic) => ({
        topic,
        analysis:
            byTopic.get(topic) ||
            "No non-accepted submissions were recorded for this topic. There is not enough data to analyse your performance here.",
    }));

    return [overall.trim(), normalisedItems];
}

async function responseGenerator(data) {
    const prompt = buildPrompt(data);
    return generateAnalysis({ prompt, normalise: normaliseTopicAnalysis });
}

module.exports = responseGenerator;
module.exports.buildPrompt = buildPrompt;
module.exports.normaliseTopicAnalysis = normaliseTopicAnalysis;
module.exports.summariseTopicData = summariseTopicData;
