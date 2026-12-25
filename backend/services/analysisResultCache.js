/**
 * Persistent cache for final AI analysis results.
 *
 * The practice sheet itself is cheap and deterministic, so it is never stored
 * in MongoDB. The expensive part is the LLM generation, which is cached under
 * a deterministic key:
 *
 *   mode + user + tutor + dataFingerprint + promptVersion + engineVersion + modelSignature
 *
 * Storage is two-level:
 *   L1: process-local Map (fast, bounded)
 *   L2: MongoDB TTL collection (shared across restarts / instances)
 *
 * L2 is best-effort. If MongoDB is disconnected or a query fails, reads fall
 * back to L1 (or a cache miss) and writes still populate L1. No request should
 * fail because the cache backend is unavailable.
 */
const { createHash } = require("crypto");
const mongoose = require("mongoose");

const DEFAULT_RESULT_TTL_MS = Number(process.env.ANALYSIS_RESULT_TTL_MS)
    || 24 * 60 * 60 * 1000;
const MAX_MEMORY_ENTRIES = Number(process.env.ANALYSIS_RESULT_MEMORY_ENTRIES)
    || 500;
const COLLECTION_NAME = "analysis_results";
const TTL_INDEX_NAME = "expiresAt_ttl";

function summariseSubmissions(submissions = []) {
    let latestId = 0;
    let latestTime = 0;

    for (const submission of submissions || []) {
        const id = Number(submission?.id) || 0;
        if (id > latestId) latestId = id;
        const time = Number(submission?.creationTimeSeconds) || 0;
        if (time > latestTime) latestTime = time;
    }

    return {
        count: Array.isArray(submissions) ? submissions.length : 0,
        latestId,
        latestTime,
    };
}

function summariseRatingHistory(history = []) {
    let latestContestId = null;
    let latestTime = 0;
    let latestNewRating = null;

    for (const contest of history || []) {
        const time = Number(contest?.ratingUpdateTimeSeconds) || 0;
        if (time >= latestTime) {
            latestTime = time;
            latestContestId = contest?.contestId ?? null;
            latestNewRating = contest?.newRating ?? null;
        }
    }

    return {
        count: Array.isArray(history) ? history.length : 0,
        latestContestId,
        latestTime,
        latestNewRating,
    };
}

/**
 * Hash only the inputs that can change the analysis. This deliberately avoids
 * wall-clock timestamps (for example evidence.generatedAt or momentum derived
 * from "now") so an unchanged Codeforces history keeps the same key.
 */
function buildDataFingerprint({
    userProfileData = {},
    userData = [],
    tutorData = [],
    userRatingHistory = [],
    problemsetMetadata = null,
} = {}) {
    const payload = {
        profile: {
            user: String(userProfileData.user || "").toLowerCase(),
            rating: userProfileData.rating ?? null,
            maxRating: userProfileData.maxRating ?? null,
            rank: userProfileData.rank ?? null,
            maxRank: userProfileData.maxRank ?? null,
            country: userProfileData.country || null,
            organization: userProfileData.organization || null,
        },
        user: summariseSubmissions(userData),
        tutor: summariseSubmissions(tutorData),
        rating: summariseRatingHistory(userRatingHistory),
        problemset: {
            totalProblems: problemsetMetadata?.totalProblems ?? null,
        },
    };

    return createHash("sha256")
        .update(JSON.stringify(payload))
        .digest("hex")
        .slice(0, 32);
}

/**
 * Build the sanitized deterministic cache key. The readable components are
 * hashed into a fixed-length hex string so arbitrary handles can never produce
 * unsafe MongoDB keys or leak into logs.
 */
function buildAnalysisResultKey({
    mode,
    user,
    tutor,
    dataFingerprint,
    promptVersion,
    engineVersion = "legacy",
    modelSignature,
}) {
    const source = [
        String(mode || "").toLowerCase(),
        String(user || "").toLowerCase(),
        String(tutor || "").toLowerCase(),
        String(dataFingerprint || ""),
        String(promptVersion || ""),
        String(engineVersion || ""),
        String(modelSignature || ""),
    ].join("|");

    return createHash("sha256").update(source).digest("hex");
}

function createMongoStore() {
    let indexPromise = null;

    function getCollection() {
        if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
            return null;
        }
        return mongoose.connection.db.collection(COLLECTION_NAME);
    }

    async function ensureTtlIndex(collection) {
        if (!indexPromise) {
            indexPromise = collection
                .createIndex(
                    { expiresAt: 1 },
                    { expireAfterSeconds: 0, name: TTL_INDEX_NAME }
                )
                .catch((error) => {
                    indexPromise = null;
                    console.warn(`[AnalysisResultCache] TTL index failed: ${error.message}`);
                });
        }
        await indexPromise;
    }

    return {
        async get(key) {
            const collection = getCollection();
            if (!collection) return null;

            await ensureTtlIndex(collection);
            const document = await collection.findOne({ _id: key });
            if (!document || !document.parsed) return null;

            const expiresAt = document.expiresAt instanceof Date
                ? document.expiresAt.getTime()
                : new Date(document.expiresAt).getTime();

            return {
                value: {
                    parsed: document.parsed,
                    provider: document.provider,
                    model: document.model || null,
                },
                expiresAt,
            };
        },

        async set(key, value, expiresAt, meta = {}) {
            const collection = getCollection();
            if (!collection) return;

            await ensureTtlIndex(collection);
            const fields = {
                parsed: value.parsed,
                provider: value.provider,
                model: value.model || null,
                expiresAt: new Date(expiresAt),
                updatedAt: new Date(),
            };
            for (const name of [
                "mode",
                "user",
                "tutor",
                "dataFingerprint",
                "promptVersion",
                "engineVersion",
                "modelSignature",
            ]) {
                if (meta[name] != null) fields[name] = String(meta[name]);
            }

            await collection.updateOne(
                { _id: key },
                { $set: fields },
                { upsert: true }
            );
        },

        async delete(key) {
            const collection = getCollection();
            if (!collection) return;
            await collection.deleteOne({ _id: key });
        },
    };
}

function createAnalysisResultCache({
    ttlMs = DEFAULT_RESULT_TTL_MS,
    maxEntries = MAX_MEMORY_ENTRIES,
    now = () => Date.now(),
    persistent = null,
    warn = (message) => console.warn(message),
} = {}) {
    const memory = new Map();

    function pruneMemory(at) {
        for (const [key, entry] of memory) {
            if (entry.expiresAt <= at) memory.delete(key);
        }
    }

    function remember(key, value, expiresAt) {
        memory.delete(key);
        memory.set(key, { value, expiresAt });
        while (memory.size > maxEntries) {
            const oldestKey = memory.keys().next().value;
            memory.delete(oldestKey);
        }
    }

    async function get(key) {
        const at = now();
        const entry = memory.get(key);
        if (entry) {
            if (entry.expiresAt > at) return entry.value;
            memory.delete(key);
        }

        if (!persistent) return null;

        try {
            const record = await persistent.get(key, at);
            if (!record || !record.value) return null;
            const expiresAt = Number(record.expiresAt);
            if (!Number.isFinite(expiresAt) || expiresAt <= at) return null;
            remember(key, record.value, expiresAt);
            return record.value;
        } catch (error) {
            warn(`[AnalysisResultCache] persistent read failed: ${error.message}`);
            return null;
        }
    }

    async function set(key, value, meta = {}) {
        const at = now();
        const expiresAt = at + ttlMs;
        pruneMemory(at);
        remember(key, value, expiresAt);

        if (persistent) {
            try {
                await persistent.set(key, value, expiresAt, meta);
            } catch (error) {
                warn(`[AnalysisResultCache] persistent write failed: ${error.message}`);
            }
        }

        return expiresAt;
    }

    async function remove(key) {
        memory.delete(key);
        if (persistent?.delete) {
            try {
                await persistent.delete(key);
            } catch (error) {
                warn(`[AnalysisResultCache] persistent delete failed: ${error.message}`);
            }
        }
    }

    return {
        get,
        set,
        delete: remove,
        clearMemory: () => memory.clear(),
        size: () => memory.size,
    };
}

/**
 * Deduplicate concurrent work by key. The first caller runs `task`; every
 * other caller with the same key awaits the same promise. Failed tasks are
 * removed so a later request can retry.
 */
function createSingleFlight() {
    const inFlight = new Map();

    return {
        run(key, task) {
            if (inFlight.has(key)) return inFlight.get(key);

            const promise = Promise.resolve()
                .then(task)
                .finally(() => {
                    if (inFlight.get(key) === promise) inFlight.delete(key);
                });

            inFlight.set(key, promise);
            return promise;
        },
        pendingCount: () => inFlight.size,
        clear: () => inFlight.clear(),
    };
}

const defaultAnalysisResultCache = createAnalysisResultCache({
    persistent: createMongoStore(),
});
const defaultSingleFlight = createSingleFlight();

async function getAnalysisResult(key) {
    return defaultAnalysisResultCache.get(key);
}

async function setAnalysisResult(key, value, meta = {}) {
    return defaultAnalysisResultCache.set(key, value, meta);
}

async function deleteAnalysisResult(key) {
    return defaultAnalysisResultCache.delete(key);
}

/**
 * Return a cached analysis when present, otherwise generate it once even when
 * multiple identical requests arrive concurrently, then persist the success.
 * Provider failures are never cached.
 */
async function getOrGenerateAnalysis({
    key,
    generate,
    meta = {},
    cache = defaultAnalysisResultCache,
    singleFlight = defaultSingleFlight,
}) {
    if (typeof generate !== "function") {
        throw new TypeError("generate must be a function");
    }

    const cached = await cache.get(key);
    if (cached) {
        return {
            parsed: cached.parsed,
            provider: cached.provider,
            model: cached.model || null,
            cached: true,
        };
    }

    return singleFlight.run(key, async () => {
        const rechecked = await cache.get(key);
        if (rechecked) {
            return {
                parsed: rechecked.parsed,
                provider: rechecked.provider,
                model: rechecked.model || null,
                cached: true,
            };
        }

        const generated = await generate();
        const record = {
            parsed: generated.parsed,
            provider: generated.provider,
            model: generated.model || null,
        };
        await cache.set(key, record, meta);

        return {
            parsed: record.parsed,
            provider: record.provider,
            model: record.model,
            cached: false,
        };
    });
}

module.exports = {
    DEFAULT_RESULT_TTL_MS,
    MAX_MEMORY_ENTRIES,
    COLLECTION_NAME,
    buildDataFingerprint,
    buildAnalysisResultKey,
    createAnalysisResultCache,
    createSingleFlight,
    getAnalysisResult,
    setAnalysisResult,
    deleteAnalysisResult,
    getOrGenerateAnalysis,
    defaultAnalysisResultCache,
    defaultSingleFlight,
};
