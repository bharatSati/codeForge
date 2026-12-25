const test = require("node:test");
const assert = require("node:assert/strict");

const {
    buildDataFingerprint,
    buildAnalysisResultKey,
    createAnalysisResultCache,
    createSingleFlight,
    getOrGenerateAnalysis,
} = require("../services/analysisResultCache");

function fingerprintInputs(overrides = {}) {
    return {
        userProfileData: {
            user: "alice",
            rating: 1300,
            maxRating: 1400,
            rank: "pupil",
            maxRank: "specialist",
            country: "India",
            organization: "Example",
        },
        userData: [
            { id: 10, creationTimeSeconds: 1000 },
            { id: 12, creationTimeSeconds: 2000 },
        ],
        tutorData: [
            { id: 20, creationTimeSeconds: 3000 },
        ],
        userRatingHistory: [
            {
                contestId: 100,
                ratingUpdateTimeSeconds: 4000,
                newRating: 1300,
            },
        ],
        problemsetMetadata: { totalProblems: 10000 },
        ...overrides,
    };
}

test("data fingerprint is stable and changes when Codeforces data changes", () => {
    const base = buildDataFingerprint(fingerprintInputs());

    assert.match(base, /^[0-9a-f]{32}$/);
    assert.equal(base, buildDataFingerprint(fingerprintInputs()));
    assert.equal(
        base,
        buildDataFingerprint(fingerprintInputs({
            userData: [
                { id: 12, creationTimeSeconds: 2000 },
                { id: 10, creationTimeSeconds: 1000 },
            ],
        })),
        "submission order should not change the fingerprint"
    );

    const newSubmission = buildDataFingerprint(fingerprintInputs({
        userData: [
            ...fingerprintInputs().userData,
            { id: 13, creationTimeSeconds: 2500 },
        ],
    }));
    assert.notEqual(newSubmission, base);

    const newTutorSubmission = buildDataFingerprint(fingerprintInputs({
        tutorData: [
            ...fingerprintInputs().tutorData,
            { id: 21, creationTimeSeconds: 3500 },
        ],
    }));
    assert.notEqual(newTutorSubmission, base);

    const newRating = buildDataFingerprint(fingerprintInputs({
        userRatingHistory: [
            {
                contestId: 101,
                ratingUpdateTimeSeconds: 5000,
                newRating: 1350,
            },
        ],
    }));
    assert.notEqual(newRating, base);

    const newProfileRating = buildDataFingerprint(fingerprintInputs({
        userProfileData: {
            ...fingerprintInputs().userProfileData,
            rating: 1350,
        },
    }));
    assert.notEqual(newProfileRating, base);
});

test("analysis result key is deterministic, sanitized, and versioned", () => {
    const baseInput = {
        mode: "epsilon",
        user: "Alice",
        tutor: "Bob",
        dataFingerprint: "a".repeat(32),
        promptVersion: "epsilon-prompt-v2",
        engineVersion: "skill-v1",
        modelSignature: "groq:openai/gpt-oss-120b:low|gemini:gemini-3.8-flash",
    };
    const key = buildAnalysisResultKey(baseInput);

    assert.match(key, /^[0-9a-f]{64}$/);
    assert.equal(key, buildAnalysisResultKey({ ...baseInput, user: "alice", tutor: "bob" }));
    assert.notEqual(key, buildAnalysisResultKey({ ...baseInput, dataFingerprint: "b".repeat(32) }));
    assert.notEqual(key, buildAnalysisResultKey({ ...baseInput, promptVersion: "epsilon-prompt-v3" }));
    assert.notEqual(key, buildAnalysisResultKey({ ...baseInput, engineVersion: "skill-v2" }));
    assert.notEqual(
        key,
        buildAnalysisResultKey({ ...baseInput, modelSignature: "groq:openai/gpt-oss-120b:medium" })
    );
    assert.notEqual(key, buildAnalysisResultKey({ ...baseInput, mode: "delta" }));
});

test("result cache loads a persisted entry into a fresh in-memory cache and expires it", async () => {
    let now = 1000;
    const persistentRecords = new Map();
    const persistent = {
        async get(key) {
            const record = persistentRecords.get(key);
            return record
                ? { value: record.value, expiresAt: record.expiresAt }
                : null;
        },
        async set(key, value, expiresAt, meta) {
            persistentRecords.set(key, { value, expiresAt, meta });
        },
        async delete(key) {
            persistentRecords.delete(key);
        },
    };
    const value = {
        parsed: ["alice, overview.", [{ rating: 800, analysis: "band" }]],
        provider: "groq",
    };

    const firstProcess = createAnalysisResultCache({
        ttlMs: 100,
        now: () => now,
        persistent,
    });
    await firstProcess.set("key-1", value, { mode: "epsilon" });
    assert.equal(persistentRecords.get("key-1").meta.mode, "epsilon");

    // Simulate a fresh backend process with an empty L1 but the same Mongo L2.
    const restartedProcess = createAnalysisResultCache({
        ttlMs: 100,
        now: () => now,
        persistent,
    });
    assert.deepEqual(await restartedProcess.get("key-1"), value);
    assert.equal(restartedProcess.size(), 1);

    now = 1200;
    assert.equal(await restartedProcess.get("key-1"), null);
    assert.equal(restartedProcess.size(), 0);
});

test("persistent cache failures fall back to memory without throwing", async () => {
    const warnings = [];
    const now = 1000;
    const persistent = {
        async get() { throw new Error("database unavailable"); },
        async set() { throw new Error("database unavailable"); },
        async delete() { throw new Error("database unavailable"); },
    };
    const cache = createAnalysisResultCache({
        ttlMs: 1000,
        now: () => now,
        persistent,
        warn: (message) => warnings.push(message),
    });
    const value = { parsed: ["overview", []], provider: "gemini" };

    await assert.doesNotReject(() => cache.set("key-2", value));
    assert.deepEqual(await cache.get("key-2"), value);
    assert.equal(warnings.length, 1);

    cache.clearMemory();
    assert.equal(await cache.get("key-2"), null);
    assert.equal(warnings.length, 2);
});

test("concurrent identical analyses share one generation and cache hits skip the provider", async () => {
    const cache = createAnalysisResultCache({ persistent: null });
    const singleFlight = createSingleFlight();
    let calls = 0;
    let releaseGate;
    const gate = new Promise((resolve) => {
        releaseGate = resolve;
    });
    const generate = async () => {
        calls += 1;
        await gate;
        return {
            parsed: ["alice, overview.", [{ rating: 800, analysis: "band" }]],
            provider: "groq",
            model: "openai/gpt-oss-120b",
        };
    };
    const request = { key: "same-key", generate, cache, singleFlight };

    const first = getOrGenerateAnalysis(request);
    const second = getOrGenerateAnalysis(request);
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(calls, 1);
    assert.equal(singleFlight.pendingCount(), 1);

    releaseGate();
    const [firstResult, secondResult] = await Promise.all([first, second]);

    assert.equal(calls, 1);
    assert.equal(singleFlight.pendingCount(), 0);
    assert.equal(firstResult.cached, false);
    assert.deepEqual(firstResult.parsed, secondResult.parsed);
    assert.equal(firstResult.provider, "groq");
    assert.equal(firstResult.model, "openai/gpt-oss-120b");

    const thirdResult = await getOrGenerateAnalysis(request);
    assert.equal(calls, 1);
    assert.equal(thirdResult.cached, true);
    assert.deepEqual(thirdResult.parsed, firstResult.parsed);
    assert.equal(thirdResult.model, "openai/gpt-oss-120b");
});

test("provider failure is not cached, retries are allowed, and a valid cache survives outages", async () => {
    const cache = createAnalysisResultCache({ persistent: null });
    const singleFlight = createSingleFlight();
    let attempts = 0;
    const generate = async () => {
        attempts += 1;
        if (attempts === 1) throw new Error("all providers failed");
        return { parsed: ["recovered", []], provider: "gemini", model: "gemini-3.8-flash" };
    };
    const request = { key: "retry-key", generate, cache, singleFlight };

    await assert.rejects(
        () => getOrGenerateAnalysis(request),
        /all providers failed/
    );
    assert.equal(await cache.get("retry-key"), null);
    assert.equal(singleFlight.pendingCount(), 0);

    const recovered = await getOrGenerateAnalysis(request);
    assert.equal(attempts, 2);
    assert.equal(recovered.cached, false);
    assert.equal(recovered.provider, "gemini");
    assert.equal(recovered.model, "gemini-3.8-flash");

    const cached = await getOrGenerateAnalysis({
        ...request,
        generate: async () => {
            throw new Error("provider outage after cache fill");
        },
    });
    assert.equal(cached.cached, true);
    assert.equal(cached.provider, "gemini");
    assert.equal(cached.model, "gemini-3.8-flash");
    assert.deepEqual(cached.parsed, ["recovered", []]);
});
