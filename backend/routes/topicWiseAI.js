const { generateAnalysis } = require("../services/aiAnalysis");
const {
    compactSkillModel,
    compactPlayer,
    compactRatingHistory,
    compactMomentum,
    compactFailureModes,
    compactLanguageProfile,
    compactTutorComparison,
    compactTopicTable,
    compactDataQuality,
} = require("../services/evidenceFormat");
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

function buildLegacyPrompt(data) {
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
  "overall": "<handle>, <one-sentence bottom line>\\n\\n<~60 words on what the data shows: strongest topics, weakest topics, main failure pattern>\\n\\n<~50 words on what to practise next>",
  "items": [
    { "topic": "implementation", "analysis": "~60-word plain-English analysis for this topic..." }
  ]
}

CLARITY RULES
- Write for a strong competitive programmer who has not seen the data. Plain, direct English; one idea per sentence; sentences under 25 words.
- Explain any term that is not everyday competitive-programming language the first time it appears.
- Use exact counts or percentages only where they support a point; do not list more than three numbers in one sentence.
- Do not write one dense paragraph. Separate the three parts of "overall" with blank lines (\\n\\n in JSON).
- Each topic item should be 2-4 short sentences: what happens in this topic, what it means, what to do. Do not stack statistics.

HARD RULES
- "items" must contain EXACTLY ${TOPICS.length} objects, one for every topic in the supplied data, in the same order.
- Use the exact lowercase topic names from the data.
- For a topic with submissions = 0, explicitly state that there are no non-accepted submissions for it and the data is insufficient.
- Do not repeat the raw table. Interpret it.
- Do not mention problems, techniques, or counts that are not implied by the supplied data.
- Use competitive-programming terminology, but no unexplained model jargon or field names.
- Return ONLY the JSON object. No markdown, no code fences, no extra text.`;
}

function buildEvidencePrompt(evidence) {
    const {
        player = {},
        skillModel = {},
        topicProfile = [],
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

    const topicTable = compactTopicTable(topicProfile);

    return `Compute a Codeforces topic-wise coaching report from the evidence below. Treat every number as a fact calculated from the player's full rated history. The 1PL model estimates ability on the problem-rating scale: P(solve at rating R) = sigmoid((ability - R) / scale). Ability is not a predicted contest rating, so gapToCurrentRating is only a readiness signal. firstTry counts only first-attempt solves. contest and practice are fitted separately. weaknessScore = overall ability - topic ability, so a larger positive value is a larger relative gap. Topic ability is fitted only when at least four problems were attempted; otherwise it is null. Confidence reflects effective sample size and standard error.

EVIDENCE (JSON)
${JSON.stringify(evidencePack)}

TOPIC TABLE (CSV, fixed order)
${topicTable}

TABLE CONVENTIONS
- contestSolvedCount and practiceSolvedCount are subsets of contestAttemptCount and practiceAttemptCount respectively. Solved can never exceed attempts.
- practiceRescues counts problems failed in contest then solved later in practice.
- ability is null when fewer than four problems were attempted; standardError and confidence describe how noisy the fit is.

WHAT TO INFER
- Relative topic strength: rank by weaknessScore, but only trust topics with enough attempts and acceptable confidence; null ability is not a weakness.
- Topic behaviour: use attempted, solved, failures, firstTryRate, nearMissRate, avgAttemptsToAC, contest/practice counts, practiceRescues, ability, standardError, and dominantFailure.
- Failure diagnosis: separate early-idea failures (low passed tests, pretest WA) from late-stage failures (system-test WA, TLE, MLE, RE) and contest-pressure failures (contest ability below practice ability).
- Momentum: recent form, activity, contest deltas, volatility, trend; stale vs current weakness.
- Language: mention only if it explains TLE, memory, or implementation failures.
- Tutor gap: use coverage, previouslyFailedProblems, neverAttemptedProblems, largest gaps, and recommendedProblems. If naming problems, use at most three from recommendedProblems and include rating and reason.
- Give a concrete, prioritised 2-week plan: topics, behaviour to fix first, what to avoid.

OUTPUT
Return ONE JSON object:
{"overall":"<handle>, <one-sentence bottom line>\\n\\n<evidence paragraph>\\n\\n<2-week plan paragraph>","items":[{"topic":"implementation","analysis":"<60-90 words in 2-4 short sentences>"}]}

CLARITY RULES
- Write for a strong competitive programmer who has not seen the evidence. Use plain, direct English: one idea per sentence, sentences under 25 words, no filler or praise.
- "overall" must be 140-190 words in exactly three paragraphs separated by blank lines. In JSON the overall string must contain \\n\\n twice. Each paragraph must be 45-60 words.
  1. Start with the handle followed by a comma and a one-sentence bottom line: strongest topics, real topic gaps, main blocker.
  2. What the evidence shows: strongest topics, weakest topics with enough evidence, and the strongest behavioural signal (failure type, contest vs practice, or momentum). Use at most two key numbers per sentence.
  3. What to do in the next two weeks: a concrete, prioritised plan with topics, what to fix first, and what to avoid.
- Explain model terms in plain words on first use: "estimated level" = fitted ability on the problem-rating scale; "uncertainty ± N" = error margin around that estimate; "gap" = how far a topic sits below your overall level; "first try" = solved on the first submission; "near miss" = failed after passing most tests.
- Never output raw field names or unexplained model jargon ("1PL", "sigmoid", "logistic", "SE", "weaknessScore", "formDelta", "contestVsPracticeDelta"). Write "uncertainty ± N", not "SE".
- Round percentages to whole numbers. Use exact numbers only where they support a point; do not list more than three numbers in one sentence.
- Each topic item with attempted>0 MUST be 60-90 words (aim for 75) in exactly 4 complete sentences of 15-25 words each. Do not write a 1-2 sentence summary. Use all three parts:
  1. What the topic's data shows: attempt volume, results, and the dominant failure pattern.
  2. What that pattern means about skill, habits, or readiness in plain terms.
  3. What to practise or avoid here, with two concrete actions or drills.
  Start with the observation, not the topic name. Do not stack statistics; develop the meaning and action instead.
- Depth example (illustrative only; never reuse its numbers or facts): "Across fourteen graph attempts you solved eight and failed six times, with wrong answers dominating the failures. The mixed results suggest you recognise the core patterns but lose accuracy when a problem combines two ideas. Spend one session writing breadth-first and shortest-path templates from memory, then check every edge case on small custom tests. Keep graph practice in the 1400-1700 range until first-try accuracy improves."

HARD RULES
- items: EXACTLY ${TOPICS.length} objects, one per topic in the supplied data, in the same order, using exact lowercase topic names. Required topics: ${TOPICS.join(", ")}. Do not omit any, including the final "interactive" entry; stopping before it is a failed answer.
- attempted=0: say there is no rated attempt in that topic and the data is insufficient; do not invent a weakness. A concise 1-2 sentence note is fine.
- attempted>0: use real counts/rates; if ability is null, say the sample is too small for a stable estimate. Hard minimum 60 words. Keep writing until the item has at least 60 words; entries under 45 words are invalid and more than a quarter below 55 words is rejected.
- Small sample rule: attempted=1, 2, or 3 still requires the full 60-90 word analysis. Explain that the estimate is noisy, what the few attempts suggest, and what to practise next; do not shorten because the sample is small.
- Interpret rows for practice; do not restate the table. Never claim solved exceeds attempts.
- Do not mention unsupported problems, techniques, or counts.
- A topic with a negative weakness score is stronger than the player's overall level. If no topic sits clearly below the overall level (gap roughly above 50 points) with acceptable confidence, say there is no material topic gap; do not manufacture a weakness from noise.
- If confidence is low or standard error is large, call the estimate noisy.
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
            items: raw.items ?? raw.topics ?? raw.topicAnalysis ?? raw.analysis ?? raw[1],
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

function topicDataNote(row) {
    if (!row || !row.attempted) {
        return "No rated attempts were recorded for this topic. There is not enough data to analyse your performance here.";
    }
    const ability = row.ability == null
        ? "not estimated"
        : `${Math.round(row.ability)} (uncertainty ± ${row.standardError ?? "n/a"}, ${row.confidence || "n/a"} confidence)`;
    const weakness = row.weaknessScore == null
        ? "n/a"
        : Math.round(row.weaknessScore * 10) / 10;
    const attempts = `${row.attempted} attempt${row.attempted === 1 ? "" : "s"}`;
    const solved = `${row.solved} solve${row.solved === 1 ? "" : "s"}`;
    const failures = `${row.failureSubmissions} failed submission${row.failureSubmissions === 1 ? "" : "s"}`;
    return `The AI response omitted this topic. Computed data only: ${attempts}, ${solved}, ${failures}, first-try rate ${formatRate(row.firstTryACRate)}, near-miss rate ${formatRate(row.nearMissRate)}, estimated level ${ability}, gap from average ${weakness}, most common failure ${row.dominantFailureVerdict || "none"}.`;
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

function normaliseTopicAnalysis(raw, evidence) {
    const { overall, items } = splitResponse(raw);
    const profileByTopic = new Map(
        (evidence?.topicProfile || []).map((row) => [row.topic, row])
    );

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

        const analysis = cleanProse(item.analysis ?? item.text ?? item.summary ?? "");
        if (analysis) byTopic.set(topic, analysis);
    }

    const normalisedItems = TOPICS.map((topic) => ({
        topic,
        analysis: byTopic.get(topic) || topicDataNote(profileByTopic.get(topic)),
    }));

    assertEnoughDetail(
        normalisedItems.map((item) => ({
            analysis: item.analysis,
            attempted: profileByTopic.get(item.topic)?.attempted || 0,
        })),
        "topic"
    );

    return [cleanProse(overall), normalisedItems];
}

async function responseGenerator(data) {
    const prompt = buildPrompt(data);
    return generateAnalysis({
        prompt,
        normalise: (raw) => normaliseTopicAnalysis(raw, data?.evidence),
    });
}

module.exports = responseGenerator;
module.exports.buildPrompt = buildPrompt;
module.exports.buildEvidencePrompt = buildEvidencePrompt;
module.exports.normaliseTopicAnalysis = normaliseTopicAnalysis;
module.exports.summariseTopicData = summariseTopicData;
