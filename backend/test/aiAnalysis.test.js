const test = require("node:test");
const assert = require("node:assert/strict");

const {
    extractJsonText,
    parseJsonResponse,
    generateAnalysis,
    AIUnavailableError,
} = require("../services/aiAnalysis");
const { TOPICS, ANALYSED_RATINGS } = require("../config/analysis");
const ratedAI = require("../routes/ratedQuestionsAI");
const topicAI = require("../routes/topicWiseAI");

const VERDICTS = [
    "MEMORY_LIMIT_EXCEEDED",
    "WRONG_ANSWER",
    "TIME_LIMIT_EXCEEDED",
    "COMPILATION_ERROR",
    "RUNTIME_ERROR",
];

function zeroVerdicts() {
    return VERDICTS.map(() => ({
        verdictCount: 0,
        totalPassedTestCases: 0,
        avgPassedTestCases: 0,
    }));
}

const ratingFixture = {
    userProfileData: { user: "alice", rating: 1200, maxRating: 1400 },
    verdict: VERDICTS,
    verdictArray: zeroVerdicts(),
    verdictRatingWise: Array.from({ length: 41 }, zeroVerdicts),
};
ratingFixture.verdictArray[1] = { verdictCount: 4, totalPassedTestCases: 20 };
ratingFixture.verdictArray[2] = { verdictCount: 1, totalPassedTestCases: 1 };
ratingFixture.verdictRatingWise[12][1] = { verdictCount: 4, totalPassedTestCases: 20 };
ratingFixture.verdictRatingWise[12][2] = { verdictCount: 1, totalPassedTestCases: 1 };

const topicFixture = {
    userProfileData: { user: "alice", rating: 1200, maxRating: 1400 },
    verdict: VERDICTS,
    verdictArray: ratingFixture.verdictArray,
    verdictTopicWise: Array.from({ length: TOPICS.length }, zeroVerdicts),
};
topicFixture.verdictTopicWise[TOPICS.indexOf("dp")][1] = {
    verdictCount: 4,
    totalPassedTestCases: 20,
};

test("JSON extraction handles fences, prose, and braces inside strings", () => {
    assert.deepEqual(parseJsonResponse('```json\n{"a":1}\n```'), { a: 1 });
    assert.deepEqual(parseJsonResponse('Here you go: {"text":"a } b { c"} done'), {
        text: "a } b { c",
    });
    assert.deepEqual(parseJsonResponse('[{"a":1},{"b":2}]'), [{ a: 1 }, { b: 2 }]);
    assert.throws(() => extractJsonText("no json here"), /did not contain JSON/);
});

test("rating data is summarised without generating conclusions", () => {
    const summary = ratedAI.summariseRatedData(ratingFixture);
    const band1200 = summary.ratingSummary.find((row) => row.rating === 1200);

    assert.equal(summary.totalSubmissions, 5);
    assert.equal(summary.ratingSummary.length, ANALYSED_RATINGS.length);
    assert.equal(band1200.dominantVerdict, "WRONG_ANSWER");
    assert.equal(band1200.avgPassedTestCases, 4.2);
});

test("topic data is summarised without generating conclusions", () => {
    const summary = topicAI.summariseTopicData(topicFixture);

    assert.equal(summary.topicSummary.length, TOPICS.length);
    assert.equal(summary.topicSummary.find((row) => row.topic === "dp").dominantVerdict, "WRONG_ANSWER");
});

test("rating normalisation fills the full 800-3500 range", () => {
    const raw = {
        overall: "alice, your problem-solving data has been compiled.",
        items: [{ rating: 1200, analysis: "WA dominates and tests pass deeply." }],
    };

    const [overall, items] = ratedAI.normaliseRatingAnalysis(raw);
    assert.equal(overall, raw.overall);
    assert.equal(items.length, ANALYSED_RATINGS.length);
    assert.equal(items.find((item) => item.rating === 1200).analysis, raw.items[0].analysis);
    assert.match(items.find((item) => item.rating === 800).analysis, /No non-accepted submissions/);
});

test("topic normalisation fills the full topic list", () => {
    const raw = {
        overall: "alice, here is your topic-wise analysis.",
        items: [{ topic: "DP", analysis: "DP submissions fail late." }],
    };

    const [overall, items] = topicAI.normaliseTopicAnalysis(raw);
    assert.equal(overall, raw.overall);
    assert.equal(items.length, TOPICS.length);
    assert.equal(items.find((item) => item.topic === "dp").analysis, raw.items[0].analysis);
    assert.match(items.find((item) => item.topic === "implementation").analysis, /No non-accepted submissions/);
});

test("Groq failure falls back to Gemini", async (t) => {
    const originalFetch = global.fetch;
    t.after(() => {
        global.fetch = originalFetch;
        delete process.env.GROQ_API_KEY;
        delete process.env.GEMINI_API_KEY;
        delete process.env.AI_PROVIDER_ORDER;
    });

    process.env.GROQ_API_KEY = "test-groq-key";
    process.env.GEMINI_API_KEY = "test-gemini-key";
    process.env.AI_PROVIDER_ORDER = "groq,gemini";

    const calls = [];
    const modelJson = {
        overall: "alice, your problem-solving data has been compiled.",
        items: [{ rating: 1200, analysis: "WA dominates and tests pass deeply." }],
    };

    global.fetch = async (url, options) => {
        calls.push(url);
        if (url.includes("api.groq.com")) {
            return { ok: false, status: 500, text: async () => "groq exploded" };
        }
        assert.match(url, /gemini-3\.8-flash/);
        const body = JSON.parse(options.body);
        assert.equal(body.generationConfig.responseMimeType, "application/json");
        return {
            ok: true,
            status: 200,
            text: async () => JSON.stringify({
                candidates: [{ content: { parts: [{ text: JSON.stringify(modelJson) }] } }],
            }),
        };
    };

    const result = await generateAnalysis({
        prompt: "Return JSON.",
        normalise: ratedAI.normaliseRatingAnalysis,
    });

    assert.equal(result.provider, "gemini");
    assert.equal(result.parsed[1].length, ANALYSED_RATINGS.length);
    assert.equal(calls.filter((url) => url.includes("api.groq.com")).length, 1);
    assert.equal(calls.filter((url) => url.includes("generativelanguage")).length, 1);
});

test("Groq success does not call Gemini", async (t) => {
    const originalFetch = global.fetch;
    t.after(() => {
        global.fetch = originalFetch;
        delete process.env.GROQ_API_KEY;
        delete process.env.GEMINI_API_KEY;
        delete process.env.AI_PROVIDER_ORDER;
    });

    process.env.GROQ_API_KEY = "test-groq-key";
    process.env.GEMINI_API_KEY = "test-gemini-key";
    process.env.AI_PROVIDER_ORDER = "groq,gemini";

    const calls = [];
    const modelJson = {
        overall: "alice, your problem-solving data has been compiled.",
        items: [{ rating: 1200, analysis: "WA dominates and tests pass deeply." }],
    };

    global.fetch = async (url, options) => {
        calls.push(url);
        const body = JSON.parse(options.body);
        assert.equal(body.model, "openai/gpt-oss-120b");
        return {
            ok: true,
            status: 200,
            text: async () => JSON.stringify({
                choices: [{ message: { content: JSON.stringify(modelJson) } }],
            }),
        };
    };

    const result = await generateAnalysis({
        prompt: "Return JSON.",
        normalise: ratedAI.normaliseRatingAnalysis,
    });

    assert.equal(result.provider, "groq");
    assert.equal(calls.filter((url) => url.includes("generativelanguage")).length, 0);
});

test("all providers failing surfaces an error instead of fabricated analysis", async (t) => {
    const originalFetch = global.fetch;
    t.after(() => {
        global.fetch = originalFetch;
        delete process.env.GROQ_API_KEY;
        delete process.env.GEMINI_API_KEY;
        delete process.env.AI_PROVIDER_ORDER;
    });

    process.env.GROQ_API_KEY = "test-groq-key";
    process.env.GEMINI_API_KEY = "test-gemini-key";
    process.env.AI_PROVIDER_ORDER = "groq,gemini";

    global.fetch = async () => ({ ok: false, status: 503, text: async () => "down" });

    await assert.rejects(
        () => generateAnalysis({
            prompt: "Return JSON.",
            normalise: ratedAI.normaliseRatingAnalysis,
        }),
        (error) => {
            assert.ok(error instanceof AIUnavailableError);
            assert.equal(error.statusCode, 502);
            assert.equal(error.providerErrors.length, 2);
            return true;
        }
    );
});

test("missing provider keys surfaces the configuration error", async (t) => {
    t.after(() => {
        delete process.env.GROQ_API_KEY;
        delete process.env.GEMINI_API_KEY;
    });

    delete process.env.GROQ_API_KEY;
    delete process.env.GEMINI_API_KEY;

    await assert.rejects(
        () => generateAnalysis({
            prompt: "Return JSON.",
            normalise: ratedAI.normaliseRatingAnalysis,
        }),
        (error) => error instanceof AIUnavailableError && error.statusCode === 503
    );
});
