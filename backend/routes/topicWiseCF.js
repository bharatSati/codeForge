const express = require("express");
const router = express.Router();
const axios = require("axios");
const ai = require("./topicWiseAI");
const { VERDICTS, TOPICS } = require("../config/analysis");
const { buildAnalysisEvidence, buildAnalyticsSummary } = require("../services/analysisEngine");
const {
    getAIErrorDetails,
    getAnalysisConfigSignature,
    getProviderModel,
} = require("../services/aiAnalysis");
const { fetchUserRating, getProblemsetMetadata } = require("../services/codeforcesData");
const {
    analysisCacheKey,
    getAnalysisCache,
    setAnalysisCache,
} = require("../services/analysisCache");
const {
    buildDataFingerprint,
    buildAnalysisResultKey,
    getAnalysisResult,
    getOrGenerateAnalysis,
} = require("../services/analysisResultCache");
const mongoose  = require("mongoose");
const { randomUUID } = require("crypto");

function problemKey(problem) {
    return `${problem.contestId}-${problem.index}`;
}

/**
 * Put tutor problems that the recommendation engine considers the best next
 * practice, first in each topic. Non-recommended problems keep their original
 * order after the ranked ones.
 */
function sortProblemsByRecommendation(list, recommended = []) {
    const rank = new Map(
        recommended.map((problem, index) => [problemKey(problem), index])
    );
    return list.sort((a, b) => {
        const aRank = rank.has(problemKey(a)) ? rank.get(problemKey(a)) : Infinity;
        const bRank = rank.has(problemKey(b)) ? rank.get(problemKey(b)) : Infinity;
        return aRank - bRank;
    });
}

function createHttpError(statusCode, body) {
    const error = new Error(body?.message || "Request failed");
    error.statusCode = statusCode;
    error.body = body;
    return error;
}

function sendRouteError(res, error, fallbackStatus = 400) {
    const statusCode = error.statusCode || fallbackStatus;
    return res.status(statusCode).json(error.body || { message: error.message });
}

function analysisResultContext(user, tutor, prepared) {
    const promptVersion = ai.PROMPT_VERSION;
    const engineVersion = prepared.dataForAi?.evidence?.version || "legacy";
    const modelSignature = getAnalysisConfigSignature();
    const key = buildAnalysisResultKey({
        mode: "delta",
        user,
        tutor,
        dataFingerprint: prepared.dataFingerprint,
        promptVersion,
        engineVersion,
        modelSignature,
    });
    const meta = {
        mode: "delta",
        user,
        tutor,
        dataFingerprint: prepared.dataFingerprint,
        promptVersion,
        engineVersion,
        modelSignature,
    };
    return { key, meta };
}

/**
 * Fetch Codeforces data and build the topic-wise practice sheet plus the
 * evidence context needed for the companion AI analysis request.
 */
async function prepareTopicSheet(user, tutor) {
    let response;
    try {
        response = await axios.get(`https://codeforces.com/api/user.info?handles=${user};${tutor}`);
    } catch (error) {
        if (error.response) {
            throw createHttpError(400, { type: 2, message: error.response.data.comment });
        }
        throw createHttpError(400, { type: 3, message: "Server Error" });
    }

    const userInfo = response.data.result[0] || {};
    const userProfileData = {
        user: userInfo.handle || user,
        rating: userInfo.rating,
        maxRating: userInfo.maxRating,
        rank: userInfo.rank,
        maxRank: userInfo.maxRank,
        country: userInfo.country,
        organization: userInfo.organization,
    };

    let userRawData, tutorRawData, userRatingHistory, problemsetMetadata;
    try {
        [userRawData, tutorRawData, userRatingHistory, problemsetMetadata] = await Promise.all([
            axios.get(`https://codeforces.com/api/user.status?handle=${user}&from=1&count=1000000000`),
            axios.get(`https://codeforces.com/api/user.status?handle=${tutor}&from=1&count=1000000000`),
            fetchUserRating(user),
            getProblemsetMetadata(),
        ]);
    } catch (error) {
        throw createHttpError(400, { message: error.message });
    }

    const userData = userRawData.data.result;
    const tutorData = tutorRawData.data.result;
    const dataFingerprint = buildDataFingerprint({
        userProfileData,
        userData,
        tutorData,
        userRatingHistory,
        problemsetMetadata,
    });

    const verdict = VERDICTS;
    const topicArray = TOPICS;
    const verdictArray = [];
    for (let i = 0; i < verdict.length; i++) {
        verdictArray.push({
            verdictCount: 0,
            totalPassedTestCases: 0,
            avgPassedTestCases: 0,
        });
    }
    const verdictTopicWise = [];
    for (let i = 0; i < topicArray.length; i++) {
        verdictTopicWise.push([]);
        for (let j = 0; j < verdict.length; j++) {
            verdictTopicWise[i].push({
                verdictCount: 0,
                totalPassedTestCases: 0,
                avgPassedTestCases: 0,
            });
        }
    }

    // Hashing the user Questions that have been accepted to prevent already done questions
    const userHash = [];
    for (let i = 0; i <= 3000; i++) userHash.push([]);
    for (let i = 0; i < userData.length; i++) {
        if (!userData[i].problem.rating) continue;
        if (userData[i].verdict !== "OK") {
            // Whenever we reach a non-accepted solution we record verdict stats
            // before skipping it from the accepted-question hash.
            for (let j = 0; j < verdict.length; j++) {
                if (userData[i].verdict === verdict[j]) {
                    verdictArray[j].verdictCount += 1;
                    verdictArray[j].totalPassedTestCases += userData[i].passedTestCount;
                }
            }

            for (let j = 0; j < userData[i].problem.tags.length; j++) {
                for (let k = 0; k < topicArray.length; k++) {
                    if (userData[i].problem.tags[j] === topicArray[k]) {
                        for (let l = 0; l < verdict.length; l++) {
                            if (userData[i].verdict === verdict[l]) {
                                verdictTopicWise[k][l].verdictCount += 1;
                                verdictTopicWise[k][l].totalPassedTestCases += userData[i].passedTestCount;
                                break;
                            }
                        }
                        break;
                    }
                }
            }
            continue;
        }
        let flag = 0;
        const contest = userData[i].problem.contestId;
        const question = userData[i].problem.index;
        for (let j = 0; j < userHash[contest].length; j++) {
            if (userHash[contest][j] === question) {
                flag = 1;
                break;
            }
        }
        if (!flag) {
            userHash[contest].push({
                question: question,
                isTaken: 0,
            });
        }
    }

    // Derive averages once so the AI receives consistent, ready-to-use data.
    for (let i = 0; i < verdictArray.length; i++) {
        verdictArray[i].avgPassedTestCases = verdictArray[i].verdictCount
            ? verdictArray[i].totalPassedTestCases / verdictArray[i].verdictCount
            : 0;
    }
    for (let i = 0; i < verdictTopicWise.length; i++) {
        for (let j = 0; j < verdictTopicWise[i].length; j++) {
            const entry = verdictTopicWise[i][j];
            entry.avgPassedTestCases = entry.verdictCount
                ? entry.totalPassedTestCases / entry.verdictCount
                : 0;
        }
    }

    // userCompleted counts solved problems shared with the tutor; total counts
    // unique accepted problems in the tutor's rated set.
    let userCompleted = 0;
    let total = 0;

    // Hashing the tutor questions that are not marked in user hash
    const tutorHash = [];
    for (let i = 0; i <= 3000; i++) tutorHash.push([]);
    for (let i = 0; i < tutorData.length; i++) {
        if (!tutorData[i].problem.rating) continue;
        const contest = tutorData[i].problem.contestId;
        const question = tutorData[i].problem.index;
        if (userHash[contest] === undefined) continue;
        let flag = 1;
        for (let j = 0; j < userHash[contest].length; j++) {
            if (userHash[contest][j].question === question) {
                if (tutorData[i].verdict === "OK" && !userHash[contest][j].isTaken) {
                    userHash[contest][j].isTaken = 1;
                    userCompleted++;
                    total++;
                }
                flag = 0;
                break;
            }
        }
        if (!flag) continue;
        for (let j = 0; j < tutorHash[contest].length; j++) {
            if (tutorHash[contest][j].index === question) {
                if (tutorData[i].verdict === "OK") {
                    tutorHash[contest][j].solution = tutorData[i].id;
                    tutorHash[contest][j].correctAttempt++;
                } else {
                    tutorHash[contest][j].incorrectAttempt++;
                }
                flag = 0;
                break;
            }
        }
        if (!flag) continue;
        tutorHash[contest].push({
            contestId: contest,
            index: question,
            tags: tutorData[i].problem.tags,
            question: tutorData[i].problem.name,
            rating: Number(tutorData[i].problem.rating),
            solution: tutorData[i].id,
            correctAttempt: 0,
            incorrectAttempt: 0,
        });
        if (tutorData[i].verdict === "OK") {
            tutorHash[contest][tutorHash[contest].length - 1].correctAttempt++;
        } else {
            tutorHash[contest][tutorHash[contest].length - 1].incorrectAttempt++;
        }
        if (tutorHash[contest][tutorHash[contest].length - 1].correctAttempt === 1) total++;
    }

    let evidence = null;
    try {
        evidence = buildAnalysisEvidence({
            userProfile: userProfileData,
            userSubmissions: userData,
            tutorSubmissions: tutorData,
            userRatingHistory,
            problemsetMetadata,
        });
    } catch (error) {
        // The submission engine is an enhancement; if it fails unexpectedly the
        // route can still request AI analysis from the legacy aggregate.
        console.error("Evidence engine failed:", error.message);
    }

    const recommendedProblems = evidence?.tutorComparison?.recommendedProblems || [];
    const analytics = evidence ? buildAnalyticsSummary(evidence) : null;

    const questionArray = [];
    for (let i = 0; i < topicArray.length; i++) questionArray.push([]);
    for (let i = 0; i < tutorHash.length; i++) {
        for (let j = 0; j < tutorHash[i].length; j++) {
            const acceptance = (tutorHash[i][j].correctAttempt / (tutorHash[i][j].correctAttempt + tutorHash[i][j].incorrectAttempt)) * 100;
            const acceptancePercentage = Math.round(acceptance * 100) / 100;
            for (let k = 0; k < tutorHash[i][j].tags.length; k++) {
                for (let l = 0; l < topicArray.length; l++) {
                    if (topicArray[l] === tutorHash[i][j].tags[k]) {
                        questionArray[l].push({
                            contestId: tutorHash[i][j].contestId,
                            index: tutorHash[i][j].index,
                            question: tutorHash[i][j].question,
                            rating: tutorHash[i][j].rating,
                            solution: tutorHash[i][j].solution,
                            acceptanceRate: `${acceptancePercentage}%`,
                        });
                        break;
                    }
                }
            }
        }
    }

    for (const bucket of questionArray) {
        sortProblemsByRecommendation(bucket, recommendedProblems);
    }

    const dataForAi = {
        userProfileData,
        verdict,
        verdictArray,
        topicArray,
        verdictTopicWise,
        evidence,
    };

    const sheetId = randomUUID();

    return {
        sheetId,
        user,
        tutor,
        avatar: userInfo.titlePhoto || null,
        userCompleted,
        total,
        questionArray,
        dataForAi,
        dataFingerprint,
        analytics,
        recommendedProblems,
    };
}

// Companion endpoint: waits on the AI providers only, using the context
// prepared by the base sheet request (or recomputes it if the cache expired).
router.get("/:user/:tutor/analysis", async (req, res) => {
    const user = req.params.user;
    const tutor = req.params.tutor;
    const cacheKey = analysisCacheKey("delta", user, tutor);

    let prepared = getAnalysisCache(cacheKey);
    if (!prepared) {
        try {
            prepared = await prepareTopicSheet(user, tutor);
            setAnalysisCache(cacheKey, prepared);
        } catch (error) {
            return sendRouteError(res, error);
        }
    }

    const { key, meta } = analysisResultContext(user, tutor, prepared);
    let aiResult;
    try {
        aiResult = await getOrGenerateAnalysis({
            key,
            meta,
            generate: async () => {
                const result = await ai(prepared.dataForAi);
                try {
                    await mongoose.connection.db.collection("delta_count").findOneAndUpdate(
                        {},
                        { $inc: { count: 1 } },
                        {
                            upsert: true,
                            returnDocument: "after",
                        }
                    );
                } catch (error) {
                    console.log(error);
                }
                return result;
            },
        });
    } catch (error) {
        console.error("Topic AI analysis failed:", error.message);
        const { statusCode, code, message } = getAIErrorDetails(error);
        return res.status(statusCode).json({ type: 4, code, message });
    }

    const { parsed, provider: aiProvider, model, cached } = aiResult;
    const aiModel = model || getProviderModel(aiProvider);

    res.status(200).json({
        type: 1,
        status: "analysis",
        sheetId: prepared.sheetId,
        parsed,
        aiProvider,
        aiModel,
        cached,
        analytics: prepared.analytics,
        recommendedProblems: prepared.recommendedProblems,
    });
});

// Base endpoint: returns the practice sheet immediately without waiting for AI.
router.get("/:user/:tutor", async (req, res) => {
    const user = req.params.user;
    const tutor = req.params.tutor;

    let prepared;
    try {
        prepared = await prepareTopicSheet(user, tutor);
    } catch (error) {
        return sendRouteError(res, error);
    }

    setAnalysisCache(analysisCacheKey("delta", user, tutor), prepared);

    const { key } = analysisResultContext(user, tutor, prepared);
    const cachedResult = await getAnalysisResult(key);
    const hasCachedAnalysis = Boolean(cachedResult?.parsed);

    res.status(200).json({
        type: 1,
        status: "sheet",
        sheetId: prepared.sheetId,
        user: prepared.user,
        tutor: prepared.tutor,
        analysisPending: !hasCachedAnalysis,
        analysis: hasCachedAnalysis
            ? {
                parsed: cachedResult.parsed,
                aiProvider: cachedResult.provider,
                aiModel: cachedResult.model || getProviderModel(cachedResult.provider),
                cached: true,
            }
            : null,
        avatar: prepared.avatar,
        userCompleted: prepared.userCompleted,
        total: prepared.total,
        questionArray: prepared.questionArray,
        analytics: prepared.analytics,
        recommendedProblems: prepared.recommendedProblems,
    });
});

module.exports = router;
