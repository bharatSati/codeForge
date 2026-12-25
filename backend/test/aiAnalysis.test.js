const test = require("node:test");
const assert = require("node:assert/strict");

const {
    extractJsonText,
    parseJsonResponse,
    generateAnalysis,
    getAIErrorDetails,
    getConfiguredProviders,
    AIUnavailableError,
} = require("../services/aiAnalysis");
const { TOPICS, ANALYSED_RATINGS } = require("../config/analysis");
const ratedAI = require("../routes/ratedQuestionsAI");
const topicAI = require("../routes/topicWiseAI");

const PATTERNS = [
    "Your practice solve level is far above your contest rating, which points to live contest execution as the main gap.",
    "Most eventual solves need retries, so first-attempt accuracy is much lower than your overall solve level.",
];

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
        patterns: PATTERNS,
        items: [{ rating: 1200, analysis: "WA dominates and tests pass deeply." }],
    };

    const [overall, items, patterns] = ratedAI.normaliseRatingAnalysis(raw);
    assert.equal(overall, raw.overall);
    assert.equal(items.length, ANALYSED_RATINGS.length);
    assert.equal(items.find((item) => item.rating === 1200).analysis, raw.items[0].analysis);
    assert.match(items.find((item) => item.rating === 800).analysis, /No rated attempts/);
    assert.deepEqual(patterns, PATTERNS);
});

test("topic normalisation fills the full topic list", () => {
    const raw = {
        overall: "alice, here is your topic-wise analysis.",
        patterns: PATTERNS,
        items: [{ topic: "DP", analysis: "DP submissions fail late." }],
    };

    const [overall, items, patterns] = topicAI.normaliseTopicAnalysis(raw);
    assert.equal(overall, raw.overall);
    assert.equal(items.length, TOPICS.length);
    assert.equal(items.find((item) => item.topic === "dp").analysis, raw.items[0].analysis);
    assert.match(items.find((item) => item.topic === "implementation").analysis, /No rated attempts/);
    assert.deepEqual(patterns, PATTERNS);
});

test("normalisers preserve paragraph breaks while cleaning excess whitespace", () => {
    const [ratedOverall] = ratedAI.normaliseRatingAnalysis({
        overall: "  alice, you are solid at easy problems.  \r\n\r\n\r\n  Your main blocker is late-stage debugging.  ",
        patterns: PATTERNS,
        items: [{ rating: 1200, analysis: "  Late-stage failures dominate.  Focus on edge cases.  " }],
    });
    assert.equal(
        ratedOverall,
        "alice, you are solid at easy problems.\n\nYour main blocker is late-stage debugging."
    );

    const [topicOverall] = topicAI.normaliseTopicAnalysis({
        overall: "  alice, math is a clear strength.   \n\n\n  DP needs work.  ",
        patterns: PATTERNS,
        items: [{ topic: "dp", analysis: "  Failures arrive late.  Slow down on edge cases.  " }],
    });
    assert.equal(topicOverall, "alice, math is a clear strength.\n\nDP needs work.");
});

test("normalisers require a substantive pattern summary", () => {
    assert.throws(
        () => ratedAI.normaliseRatingAnalysis({
            overall: "alice, test.",
            items: [{ rating: 1200, analysis: "Present." }],
        }),
        /missing the pattern summary/
    );
    assert.throws(
        () => topicAI.normaliseTopicAnalysis({
            overall: "alice, test.",
            patterns: ["Too short."],
            items: [{ topic: "math", analysis: "Present." }],
        }),
        /missing the pattern summary|too brief/
    );
    assert.throws(
        () => ratedAI.normaliseRatingAnalysis({
            overall: "alice, test.",
            patterns: ["Short one here.", "Another short bullet here."],
            items: [{ rating: 1200, analysis: "Present." }],
        }),
        /too brief/
    );

    const [, , patterns] = ratedAI.normaliseRatingAnalysis({
        overall: "alice, test.",
        patterns: [
            "  - One pattern explaining two metrics together in a full sentence.  ",
            "* Another pattern linking practice and contest behavior in plain words.",
        ],
        items: [{ rating: 1200, analysis: "Present." }],
    }, {
        ratingProfile: [{ rating: 1200, attempted: 1 }],
    });
    assert.deepEqual(patterns, [
        "One pattern explaining two metrics together in a full sentence.",
        "Another pattern linking practice and contest behavior in plain words.",
    ]);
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
        patterns: PATTERNS,
        items: [{ rating: 1200, analysis: "WA dominates and tests pass deeply." }],
    };

    global.fetch = async (url, options) => {
        calls.push(url);
        if (url.includes("api.groq.com")) {
            return { ok: false, status: 400, text: async () => "groq rejected the request" };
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
    assert.equal(result.model, "gemini-3.8-flash");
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
        patterns: PATTERNS,
        items: [{ rating: 1200, analysis: "WA dominates and tests pass deeply." }],
    };

    global.fetch = async (url, options) => {
        calls.push(url);
        const body = JSON.parse(options.body);
        assert.equal(body.model, "openai/gpt-oss-120b");
        assert.equal(body.reasoning_effort, "low");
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
    assert.equal(result.model, "openai/gpt-oss-120b");
    assert.equal(calls.filter((url) => url.includes("generativelanguage")).length, 0);
});

test("Groq retries without response_format when the model rejects it", async (t) => {
    const originalFetch = global.fetch;
    t.after(() => {
        global.fetch = originalFetch;
        delete process.env.GROQ_API_KEY;
        delete process.env.GEMINI_API_KEY;
        delete process.env.AI_PROVIDER_ORDER;
    });

    process.env.GROQ_API_KEY = "test-groq-key";
    process.env.AI_PROVIDER_ORDER = "groq";

    const calls = [];
    const modelJson = {
        overall: "alice, your problem-solving data has been compiled.",
        patterns: PATTERNS,
        items: [{ rating: 1200, analysis: "WA dominates and tests pass deeply." }],
    };

    global.fetch = async (url, options) => {
        calls.push(url);
        const body = JSON.parse(options.body);
        if (calls.length === 1) {
            assert.deepEqual(body.response_format, { type: "json_object" });
            return {
                ok: false,
                status: 400,
                text: async () => "response_format is not supported for this model",
            };
        }
        assert.equal(body.response_format, undefined);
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
    assert.equal(calls.length, 2);
});

test("a transient provider 503 is retried once before failing over", async (t) => {
    const originalFetch = global.fetch;
    t.after(() => {
        global.fetch = originalFetch;
        delete process.env.GROQ_API_KEY;
        delete process.env.GEMINI_API_KEY;
        delete process.env.AI_PROVIDER_ORDER;
    });

    process.env.GROQ_API_KEY = "test-groq-key";
    process.env.AI_PROVIDER_ORDER = "groq";

    const calls = [];
    const modelJson = {
        overall: "alice, your problem-solving data has been compiled.",
        patterns: PATTERNS,
        items: [{ rating: 1200, analysis: "WA dominates and tests pass deeply." }],
    };

    global.fetch = async (url, options) => {
        calls.push(url);
        if (calls.length === 1) {
            return {
                ok: false,
                status: 503,
                text: async () => "This model is currently experiencing high demand.",
            };
        }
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
    assert.equal(calls.length, 2);
});

test("a Groq 429 honours the retry-after window before retrying", async (t) => {
    const originalFetch = global.fetch;
    t.after(() => {
        global.fetch = originalFetch;
        delete process.env.GROQ_API_KEY;
        delete process.env.AI_PROVIDER_ORDER;
    });

    process.env.GROQ_API_KEY = "test-groq-key";
    process.env.AI_PROVIDER_ORDER = "groq";

    const calls = [];
    const modelJson = {
        overall: "alice, your problem-solving data has been compiled.",
        patterns: PATTERNS,
        items: [{ rating: 1200, analysis: "WA dominates and tests pass deeply." }],
    };

    global.fetch = async (url) => {
        calls.push(url);
        if (calls.length === 1) {
            return {
                ok: false,
                status: 429,
                headers: { get: (name) => (name === "retry-after" ? "0" : null) },
                text: async () => JSON.stringify({
                    error: { message: "Rate limit reached. Please try again in 0s." },
                }),
            };
        }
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
    assert.equal(calls.length, 2);
});

test("Groq retries with cheaper reasoning when JSON validation fails", async (t) => {
    const originalFetch = global.fetch;
    t.after(() => {
        global.fetch = originalFetch;
        delete process.env.GROQ_API_KEY;
        delete process.env.GEMINI_API_KEY;
        delete process.env.AI_PROVIDER_ORDER;
        delete process.env.GROQ_REASONING_EFFORT;
    });

    process.env.GROQ_API_KEY = "test-groq-key";
    process.env.AI_PROVIDER_ORDER = "groq";
    process.env.GROQ_REASONING_EFFORT = "high";

    const calls = [];
    const modelJson = {
        overall: "alice, your problem-solving data has been compiled.",
        patterns: PATTERNS,
        items: [{ rating: 1200, analysis: "WA dominates and tests pass deeply." }],
    };

    global.fetch = async (url, options) => {
        calls.push(url);
        const body = JSON.parse(options.body);
        if (calls.length === 1) {
            assert.equal(body.reasoning_effort, "high");
            assert.deepEqual(body.response_format, { type: "json_object" });
            return {
                ok: false,
                status: 400,
                text: async () => JSON.stringify({
                    error: {
                        message: "Failed to validate JSON.",
                        code: "json_validate_failed",
                        failed_generation: "",
                    },
                }),
            };
        }
        assert.equal(body.reasoning_effort, "low");
        assert.equal(body.response_format, undefined);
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
    assert.equal(calls.length, 2);
});

test("missing provider keys returns a clear configuration error", () => {
    const details = getAIErrorDetails(
        new AIUnavailableError("No AI provider is configured.", {
            code: "AI_NOT_CONFIGURED",
            statusCode: 503,
        })
    );
    assert.equal(details.statusCode, 503);
    assert.match(details.message, /not configured/i);
    assert.match(details.message, /GROQ_API_KEY/);
    assert.match(details.message, /GEMINI_API_KEY/);
});

test("provider failures explain what went wrong without leaking raw responses", () => {
    const details = getAIErrorDetails(
        new AIUnavailableError("All configured AI providers failed.", {
            code: "AI_PROVIDERS_FAILED",
            statusCode: 502,
            providerErrors: [
                { provider: "groq", message: "Groq HTTP 429: secret detail" },
                { provider: "gemini", message: "Gemini request timed out after 30000ms" },
            ],
        })
    );
    assert.equal(details.statusCode, 502);
    assert.match(details.message, /Groq hit its rate limit/);
    assert.match(details.message, /Gemini timed out/);
    assert.match(details.message, /Wait a moment/);
    assert.doesNotMatch(details.message, /secret detail/);
});

test("invalid provider output and auth failures are described clearly", () => {
    const invalid = getAIErrorDetails(
        new AIUnavailableError("All configured AI providers failed.", {
            code: "AI_PROVIDERS_FAILED",
            statusCode: 502,
            providerErrors: [
                { provider: "groq", message: "Groq HTTP 400: json_validate_failed" },
                { provider: "gemini", message: "Gemini returned an empty response" },
            ],
        })
    );
    assert.match(invalid.message, /Groq returned an incomplete or invalid response/);
    assert.match(invalid.message, /Gemini returned an incomplete or invalid response/);

    const auth = getAIErrorDetails(
        new AIUnavailableError("All configured AI providers failed.", {
            code: "AI_PROVIDERS_FAILED",
            statusCode: 502,
            providerErrors: [
                { provider: "groq", message: "Groq HTTP 401: invalid_api_key" },
            ],
        })
    );
    assert.match(auth.message, /Groq's API key was rejected/);
    assert.match(auth.message, /Check the server's AI provider settings/);
});

test("validation failures and rejected Gemini keys are described clearly", () => {
    const details = getAIErrorDetails(
        new AIUnavailableError("All configured AI providers failed.", {
            code: "AI_PROVIDERS_FAILED",
            statusCode: 502,
            providerErrors: [
                { provider: "groq", message: "AI response is too brief: 5/8 rating band analyses are under 45 words" },
                { provider: "gemini", message: "Gemini HTTP 400: API_KEY_INVALID" },
            ],
        })
    );
    assert.match(details.message, /Groq returned an incomplete or invalid response/);
    assert.match(details.message, /Gemini's API key was rejected/);
    assert.match(details.message, /Check the server's AI provider settings/);
    assert.doesNotMatch(details.message, /unexpected error/);
    assert.doesNotMatch(details.message, /HTTP 400/);

    const model = getAIErrorDetails(
        new AIUnavailableError("All configured AI providers failed.", {
            code: "AI_PROVIDERS_FAILED",
            statusCode: 502,
            providerErrors: [
                { provider: "groq", message: "Groq HTTP 400: model_decommissioned" },
            ],
        })
    );
    assert.match(model.message, /Groq could not find its configured model/);
});

test("an unconfigured Gemini key is skipped and never reported", async (t) => {
    const originalFetch = global.fetch;
    t.after(() => {
        global.fetch = originalFetch;
        delete process.env.GROQ_API_KEY;
        delete process.env.GEMINI_API_KEY;
        delete process.env.AI_API_KEY;
        delete process.env.AI_PROVIDER_ORDER;
    });

    process.env.GROQ_API_KEY = "test-groq-key";
    delete process.env.GEMINI_API_KEY;
    delete process.env.AI_API_KEY;
    delete process.env.AI_PROVIDER_ORDER;

    assert.deepEqual(getConfiguredProviders(), ["groq"]);

    const calls = [];
    global.fetch = async (url) => {
        calls.push(url);
        return {
            ok: true,
            status: 200,
            text: async () => JSON.stringify({
                choices: [{
                    message: {
                        content: JSON.stringify({
                            overall: "alice, the model omitted the rating analysis array.",
                        }),
                    },
                }],
            }),
        };
    };

    await assert.rejects(
        () => generateAnalysis({
            prompt: "Return JSON.",
            normalise: ratedAI.normaliseRatingAnalysis,
        }),
        (error) => {
            assert.ok(error instanceof AIUnavailableError);
            assert.equal(error.providerErrors.length, 1);
            assert.equal(error.providerErrors[0].provider, "groq");
            const details = getAIErrorDetails(error);
            assert.match(details.message, /Groq returned an incomplete or invalid response/);
            assert.doesNotMatch(details.message, /Gemini/);
            return true;
        }
    );
    assert.equal(calls.length, 1);
    assert.match(calls[0], /api\.groq\.com/);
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
