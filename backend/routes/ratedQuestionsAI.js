const { generateAnalysis } = require("../services/aiAnalysis");
const {
    ANALYSED_RATINGS,
    MIN_ANALYSED_RATING,
    MAX_ANALYSED_RATING,
} = require("../config/analysis");

/**
 * Turn the route's nested counters into a compact, AI-friendly summary.
 * This is data aggregation only; all conclusions come from the model.
 */
function summariseRatedData(data) {
    const { verdict, verdictArray = [], verdictRatingWise = [], userProfileData = {} } = data;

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

    const ratingSummary = ANALYSED_RATINGS.map((rating) => {
        const row = verdictRatingWise[rating / 100] || [];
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
            rating,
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
        ratingSummary,
    };
}

function buildPrompt(data) {
    const summary = summariseRatedData(data);

    return `Analyse this Codeforces player's RATED, NON-ACCEPTED submissions.

DATA SCOPE
- Only rated problems with a known rating are included.
- Only non-accepted submissions are counted (WA, TLE, MLE, CE, RE).
- "avgPassedTestCases" is the average number of tests passed before failing. A high value means the idea was close; a low value means the approach or rating was likely too ambitious.
- A rating with submissions = 0 has no evidence. Say that clearly and do not invent weaknesses for it.

PLAYER
${JSON.stringify({
    user: summary.user,
    currentRating: summary.currentRating,
    maxRating: summary.maxRating,
}, null, 2)}

OVERALL VERDICT TOTALS
Total non-accepted submissions: ${summary.totalSubmissions}
${JSON.stringify(summary.overall, null, 2)}

RATING-WISE DATA (800 to 3500, ascending)
${JSON.stringify(summary.ratingSummary, null, 2)}

WHAT TO INFER
- The rating band where performance is stable, the band where failures spike, and the current practical ceiling.
- Whether failures are late-stage (edge cases, constraints, implementation) or early-stage (wrong model, wrong approach, weak fundamentals).
- Which verdict types dominate and what that implies about debugging habits, complexity awareness, and edge-case handling.
- The best next rating range to practise for the highest return.

OUTPUT CONTRACT
Return ONE JSON object with exactly these keys:
{
  "overall": "Start with the player's actual handle followed by a comma, then a direct ~110-word assessment. Use exact counts or percentages from the data. Name the strongest band, the breakdown band, and a concrete practice strategy. No praise, no filler.",
  "items": [
    { "rating": 800, "analysis": "~60-word analysis for this rating..." }
  ]
}

HARD RULES
- "items" must contain EXACTLY ${ANALYSED_RATINGS.length} objects, one for every rating from ${MIN_ANALYSED_RATING} to ${MAX_ANALYSED_RATING} inclusive, in ascending order.
- Every rating value must be a multiple of 100.
- For a rating with submissions = 0, explicitly state that there are no non-accepted submissions at that rating and the data is insufficient.
- Do not repeat the raw table. Interpret it.
- Do not mention problems, topics, or techniques that are not implied by the supplied data.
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
            items: raw.items ?? raw.ratings ?? raw.ratingAnalysis ?? raw.analysis ?? raw[1],
        };
    }

    throw new Error("AI response was not a JSON object or array");
}

function normaliseRatingAnalysis(raw) {
    const { overall, items } = splitResponse(raw);

    if (typeof overall !== "string" || !overall.trim()) {
        throw new Error("AI response is missing the overall assessment");
    }

    // Accept either an array of items or an object keyed by rating, since some
    // models prefer maps even when asked for an array.
    const itemList = Array.isArray(items)
        ? items
        : items && typeof items === "object"
            ? Object.entries(items).map(([rating, value]) =>
                typeof value === "string" ? { rating, analysis: value } : { rating, ...value }
            )
            : [];

    if (!itemList.length) {
        throw new Error("AI response is missing the rating analysis array");
    }

    const byRating = new Map();

    for (const item of itemList) {
        if (!item || typeof item !== "object") continue;

        const rawRating = item.rating ?? item.level ?? item.bucket;
        const rating = Number(rawRating);
        if (!Number.isFinite(rating)) continue;

        const rounded = Math.round(rating / 100) * 100;
        if (rounded < MIN_ANALYSED_RATING || rounded > MAX_ANALYSED_RATING) continue;

        const analysis = String(item.analysis ?? item.text ?? item.summary ?? "").trim();
        if (analysis) byRating.set(rounded, analysis);
    }

    const normalisedItems = ANALYSED_RATINGS.map((rating) => ({
        rating,
        analysis:
            byRating.get(rating) ||
            "No non-accepted submissions were recorded at this rating. There is not enough data to analyse your performance here.",
    }));

    return [overall.trim(), normalisedItems];
}

async function responseGenerator(data) {
    const prompt = buildPrompt(data);
    return generateAnalysis({ prompt, normalise: normaliseRatingAnalysis });
}

module.exports = responseGenerator;
module.exports.buildPrompt = buildPrompt;
module.exports.normaliseRatingAnalysis = normaliseRatingAnalysis;
module.exports.summariseRatedData = summariseRatedData;
