const axios = require("axios");

const PROBLEMSET_TTL_MS = Number(process.env.PROBLEMSET_CACHE_TTL_MS) || 6 * 60 * 60 * 1000;
const RATING_TTL_MS = Number(process.env.RATING_CACHE_TTL_MS) || 10 * 60 * 1000;

let problemsetCache = { fetchedAt: 0, data: null, promise: null };
const ratingCache = new Map();

function problemKey(contestId, index) {
    return `${contestId}-${index}`;
}

function isFresh(fetchedAt, ttl) {
    return fetchedAt > 0 && Date.now() - fetchedAt < ttl;
}

async function fetchUserRating(handle) {
    const cacheKey = String(handle || "").toLowerCase();
    const cached = ratingCache.get(cacheKey);
    if (cached && isFresh(cached.fetchedAt, RATING_TTL_MS)) return cached.data;

    try {
        const response = await axios.get(
            `https://codeforces.com/api/user.rating?handle=${encodeURIComponent(handle)}`
        );
        if (response.data?.status !== "OK") {
            throw new Error(response.data?.comment || "user.rating failed");
        }
        const result = Array.isArray(response.data.result) ? response.data.result : [];
        ratingCache.set(cacheKey, { fetchedAt: Date.now(), data: result });
        return result;
    } catch (error) {
        console.warn(`[Codeforces] user.rating failed for ${handle}: ${error.message}`);
        return cached?.data || [];
    }
}

async function getProblemsetMetadata() {
    if (problemsetCache.data && isFresh(problemsetCache.fetchedAt, PROBLEMSET_TTL_MS)) {
        return problemsetCache.data;
    }
    if (problemsetCache.promise) return problemsetCache.promise;

    problemsetCache.promise = (async () => {
        try {
            const response = await axios.get("https://codeforces.com/api/problemset.problems");
            if (response.data?.status !== "OK") {
                throw new Error(response.data?.comment || "problemset.problems failed");
            }

            const byKey = new Map();
            for (const problem of response.data.result?.problems || []) {
                byKey.set(problemKey(problem.contestId, problem.index), {
                    contestId: problem.contestId,
                    index: problem.index,
                    name: problem.name,
                    rating: problem.rating ?? null,
                    tags: problem.tags || [],
                    points: problem.points ?? null,
                    solvedCount: 0,
                });
            }
            for (const stat of response.data.result?.problemStatistics || []) {
                const entry = byKey.get(problemKey(stat.contestId, stat.index));
                if (entry) entry.solvedCount = stat.solvedCount || 0;
            }

            const data = {
                fetchedAt: new Date().toISOString(),
                byKey,
                totalProblems: byKey.size,
            };
            problemsetCache = { fetchedAt: Date.now(), data, promise: null };
            return data;
        } catch (error) {
            console.warn(`[Codeforces] problemset.problems failed: ${error.message}`);
            problemsetCache.promise = null;
            // A stale snapshot is better than no global metadata.
            return problemsetCache.data || null;
        }
    })();

    return problemsetCache.promise;
}

module.exports = {
    fetchUserRating,
    getProblemsetMetadata,
    problemKey,
};
