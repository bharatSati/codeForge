/**
 * Short-lived in-memory cache for prepared sheet data.
 *
 * The base sheet request computes the Codeforces summaries and analytics
 * evidence, then returns immediately. The companion `/analysis` request reads
 * the prepared context from here and only waits on the AI provider.
 */
const DEFAULT_TTL_MS = 15 * 60 * 1000;
const MAX_ENTRIES = 200;

const store = new Map();

function pruneExpired(now = Date.now()) {
    for (const [key, entry] of store) {
        if (entry.expiresAt <= now) store.delete(key);
    }
}

function setAnalysisCache(key, value, ttlMs = DEFAULT_TTL_MS) {
    const now = Date.now();
    pruneExpired(now);
    store.set(key, { value, expiresAt: now + ttlMs });
    while (store.size > MAX_ENTRIES) {
        const oldestKey = store.keys().next().value;
        store.delete(oldestKey);
    }
}

function getAnalysisCache(key) {
    const entry = store.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= Date.now()) {
        store.delete(key);
        return null;
    }
    return entry.value;
}

function deleteAnalysisCache(key) {
    store.delete(key);
}

function analysisCacheKey(mode, user, tutor) {
    return `${mode}:${String(user).toLowerCase()}:${String(tutor).toLowerCase()}`;
}

module.exports = {
    DEFAULT_TTL_MS,
    setAnalysisCache,
    getAnalysisCache,
    deleteAnalysisCache,
    analysisCacheKey,
};
