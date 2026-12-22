const { generateAnalysis } = require("../services/aiAnalysis");
const {
    compactSkillModel,
    compactPlayer,
    compactRatingHistory,
    compactMomentum,
    compactFailureModes,
    compactLanguageProfile,
    compactTutorComparison,
    compactRatingTable,
    compactDataQuality,
} = require("../services/evidenceFormat");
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

function buildLegacyPrompt(data) {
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
  "overall": "<handle>, <one-sentence bottom line>\\n\\n<~60 words on what the data shows: strongest band, breakdown band, main failure pattern>\\n\\n<~50 words on what to practise next>",
  "items": [
    { "rating": 800, "analysis": "~60-word plain-English analysis for this rating..." }
  ]
}

CLARITY RULES
- Write for a strong competitive programmer who has not seen the data. Plain, direct English; one idea per sentence; sentences under 25 words.
- Explain any term that is not everyday competitive-programming language the first time it appears.
- Use exact counts or percentages only where they support a point; do not list more than three numbers in one sentence.
- Do not write one dense paragraph. Separate the three parts of "overall" with blank lines (\\n\\n in JSON).
- Each rating item should be 2-4 short sentences: what happens at this rating, what it means, what to do. Do not stack statistics.

HARD RULES
- "items" must contain EXACTLY ${ANALYSED_RATINGS.length} objects, one for every rating from ${MIN_ANALYSED_RATING} to ${MAX_ANALYSED_RATING} inclusive, in ascending order.
- Every rating value must be a multiple of 100.
- For a rating with submissions = 0, explicitly state that there are no non-accepted submissions at that rating and the data is insufficient.
- Do not repeat the raw table. Interpret it.
- Do not mention problems, topics, or techniques that are not implied by the supplied data.
- Use competitive-programming terminology, but no unexplained model jargon or field names.
- Return ONLY the JSON object. No markdown, no code fences, no extra text.`;
}

function buildEvidencePrompt(evidence) {
    const {
        player = {},
        skillModel = {},
        ratingProfile = [],
        failureModes = {},
        momentum = {},
        ratingHistory = {},
        tutorComparison = {},
        languageProfile = {},
        dataQuality = {},
    } = evidence;

    const evidencePack = {
        player: compactPlayer(player),
        skillModel: compactSkillModel(skillModel),
        ratingHistory: compactRatingHistory(ratingHistory),
        momentum: compactMomentum(momentum),
        languageProfile: compactLanguageProfile(languageProfile),
        failureModes: compactFailureModes(failureModes),
        tutorComparison: compactTutorComparison(tutorComparison),
        dataQuality: compactDataQuality(dataQuality),
    };

    const ratingTable = compactRatingTable(ratingProfile);

    return `Compute a Codeforces coaching report from the evidence below. Treat every number as a fact calculated from the player's full rated history. The 1PL model estimates ability on the problem-rating scale: P(solve at rating R) = sigmoid((ability - R) / scale). Ability is not a predicted contest rating, so gapToCurrentRating is only a readiness signal. firstTry counts only first-attempt solves. contest and practice are fitted separately. Confidence reflects effective sample size and standard error.

EVIDENCE (JSON)
${JSON.stringify(evidencePack)}

RATING TABLE (CSV, 800-3500 ascending)
${ratingTable}

TABLE CONVENTIONS
- contestSolvedCount and practiceSolvedCount are subsets of contestAttemptCount and practiceAttemptCount respectively. Solved can never exceed attempts.
- practiceRescues counts problems failed in contest then solved later in practice.
- observedSolveRate is solved/attempted for that band. predictedSolveProbability comes from the fitted model.

WHAT TO INFER
- Rating readiness: current rating vs ability and zones, with uncertainty.
- Band behaviour: use attempted, solved, failures, firstTryRate, nearMissRate, avgAttemptsToAC, contest/practice counts, practiceRescues, observedSolveRate, predictedSolveProbability, and dominantFailure.
- Failure diagnosis: separate early-idea failures (low passed tests, pretest WA) from late-stage failures (system-test WA, TLE, MLE, RE) and contest-pressure failures (contest ability below practice ability).
- Momentum: recent form, activity, contest deltas, volatility, trend; stale vs current weakness.
- Language: mention only if it explains TLE, memory, or implementation failures.
- Tutor gap: use coverage, previouslyFailedProblems, neverAttemptedProblems, largest gaps, and recommendedProblems. If naming problems, use at most three from recommendedProblems and include rating and reason.
- Give a concrete, prioritised 2-week plan: rating bands, behaviour to fix first, what to stop.

OUTPUT
Return ONE JSON object:
{"overall":"<handle>, <one-sentence bottom line>\\n\\n<evidence paragraph>\\n\\n<2-week plan paragraph>","items":[{"rating":800,"analysis":"<60-90 words in 2-4 short sentences>"}]}

CLARITY RULES
- Write for a strong competitive programmer who has not seen the evidence. Use plain, direct English: one idea per sentence, sentences under 25 words, no filler or praise.
- "overall" must be 140-190 words in exactly three paragraphs separated by blank lines. In JSON the overall string must contain \\n\\n twice. Each paragraph must be 45-60 words.
  1. Start with the handle followed by a comma and a one-sentence bottom line: current level, main strength, main blocker.
  2. What the evidence shows: one clear strength, the main blocker, and the strongest behavioural signal (failure type, contest vs practice, or momentum). Use at most two key numbers per sentence.
  3. What to do in the next two weeks: a concrete, prioritised plan with rating range, what to fix first, and what to stop.
- Explain model terms in plain words on first use: "estimated level" = fitted ability on the problem-rating scale; "uncertainty ± N" = error margin around that estimate; "comfort / stretch / too-hard bands" = problem ratings where you should be reliable / stretched / overextended; "first try" = solved on the first submission; "near miss" = failed after passing most tests.
- Never output raw field names or unexplained model jargon ("1PL", "sigmoid", "logistic", "SE", "formDelta", "weaknessScore", "contestVsPracticeDelta"). Write "uncertainty ± N", not "SE".
- Round percentages to whole numbers. Use exact numbers only where they support a point; do not list more than three numbers in one sentence.
- Each rating item with attempted>0 MUST be 60-90 words (aim for 75) in exactly 4 complete sentences of 15-25 words each. Do not write a 1-2 sentence summary. Use all three parts:
  1. What the band's data shows: attempt volume, results, and the dominant failure pattern.
  2. What that pattern means about skill, habits, or readiness in plain terms.
  3. What to practise or avoid here, with two concrete actions or drills.
  Start with the observation, not "At rating X". Do not stack statistics; develop the meaning and action instead.
- Depth example (illustrative only; never reuse its numbers or facts): "Six attempts in the 1500 band produced two solves and four failures, mostly wrong answers after passing most tests. The low observed rate against the model's high prediction points to fragile implementation rather than missing ideas. Before submitting, test both the smallest and largest allowed cases and walk through every boundary condition by hand. Practise six 1500-rated problems this week and review each failed submission before opening the next one."

HARD RULES
- items: EXACTLY ${ANALYSED_RATINGS.length} objects, every rating ${MIN_ANALYSED_RATING}-${MAX_ANALYSED_RATING} in ascending order, multiples of 100. Required ratings: ${ANALYSED_RATINGS.join(", ")}.
- attempted=0: say there is no rated attempt at that band and the data is insufficient; do not invent a weakness. A concise 1-2 sentence note is fine.
- attempted>0: use real counts/rates; compare observed solve rate with predicted solve probability when both exist. Hard minimum 60 words. Keep writing until the item has at least 60 words; entries under 45 words are invalid and more than a quarter below 55 words is rejected.
- Small sample rule: attempted=1, 2, or 3 still requires the full 60-90 word analysis. Explain that the estimate is noisy, what the few attempts suggest, and what to practise next; do not shorten because the sample is small.
- Interpret rows for practice; do not restate the table. Never claim solved exceeds attempts.
- A band with observedSolveRate near 1 but a low firstTryRate is mastered with iteration cost. Describe the cost, not an inability or deficiency.
- Do not mention unsupported problems, topics, techniques, or counts.
- If confidence is low or standardError is large, call the estimate noisy.
- If skillModel.available is false, do not invent ability or zones; say the sample is too small.
- Use competitive-programming terminology, but no unexplained model jargon or field names. Return ONLY the JSON object, no markdown or prose.

FINAL LENGTH CHECK
Before returning, verify the overall assessment is 140-190 words and every item with attempted>0 is 60-90 words. Expand any short item with specific interpretation and concrete actions until it meets the minimum.`;
}

function buildPrompt(data) {
    if (data?.evidence) return buildEvidencePrompt(data.evidence);
    return buildLegacyPrompt(data);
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

const MIN_ITEM_WORDS = 45;
const MIN_ITEMS_FOR_LENGTH_CHECK = 4;

function formatRate(value) {
    return typeof value === "number" && Number.isFinite(value)
        ? `${Math.round(value * 1000) / 10}%`
        : "n/a";
}

function wordCount(text) {
    return String(text).trim().split(/\s+/).filter(Boolean).length;
}

function assertEnoughDetail(entries, label) {
    const provided = entries.filter((entry) => entry.attempted > 0);
    if (provided.length < MIN_ITEMS_FOR_LENGTH_CHECK) return;
    const short = provided.filter((entry) => wordCount(entry.analysis) < MIN_ITEM_WORDS);
    if (short.length > provided.length / 2) {
        throw new Error(
            `AI response is too brief: ${short.length}/${provided.length} ${label} analyses are under ${MIN_ITEM_WORDS} words`
        );
    }
}

function ratingDataNote(row) {
    if (!row || !row.attempted) {
        return "No rated attempts were recorded at this rating. There is not enough data to analyse your performance here.";
    }
    const attempts = `${row.attempted} attempt${row.attempted === 1 ? "" : "s"}`;
    const solved = `${row.solved} solve${row.solved === 1 ? "" : "s"}`;
    const failures = `${row.failureSubmissions} failed submission${row.failureSubmissions === 1 ? "" : "s"}`;
    return `The AI response omitted this rating band. Computed data only: ${attempts}, ${solved}, ${failures}, first-try rate ${formatRate(row.firstTryACRate)}, near-miss rate ${formatRate(row.nearMissRate)}, most common failure ${row.dominantFailureVerdict || "none"}.`;
}

function cleanProse(text) {
    return String(text)
        .replace(/\r\n?/g, "\n")
        .replace(/[ \t]+\n/g, "\n")
        .replace(/\n[ \t]+/g, "\n")
        .replace(/[ \t]{2,}/g, " ")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
}

function normaliseRatingAnalysis(raw, evidence) {
    const { overall, items } = splitResponse(raw);
    const profileByRating = new Map(
        (evidence?.ratingProfile || []).map((row) => [row.rating, row])
    );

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

        const analysis = cleanProse(item.analysis ?? item.text ?? item.summary ?? "");
        if (analysis) byRating.set(rounded, analysis);
    }

    const normalisedItems = ANALYSED_RATINGS.map((rating) => ({
        rating,
        analysis: byRating.get(rating) || ratingDataNote(profileByRating.get(rating)),
    }));

    assertEnoughDetail(
        normalisedItems.map((item) => ({
            analysis: item.analysis,
            attempted: profileByRating.get(item.rating)?.attempted || 0,
        })),
        "rating band"
    );

    return [cleanProse(overall), normalisedItems];
}

async function responseGenerator(data) {
    const prompt = buildPrompt(data);
    return generateAnalysis({
        prompt,
        normalise: (raw) => normaliseRatingAnalysis(raw, data?.evidence),
    });
}

module.exports = responseGenerator;
module.exports.buildPrompt = buildPrompt;
module.exports.buildEvidencePrompt = buildEvidencePrompt;
module.exports.normaliseRatingAnalysis = normaliseRatingAnalysis;
module.exports.summariseRatedData = summariseRatedData;
