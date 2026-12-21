/**
 * Compact, token-efficient formatting for AI prompts.
 *
 * The evidence engine returns rich nested objects. Sending them as pretty JSON
 * costs too many tokens for Groq's on-demand tier (8k tokens/minute), so the
 * prompt layer flattens them into short field names and CSV-like tables. The
 * values are unchanged; only the presentation is compressed.
 */

function valueOrNa(value, digits = 3) {
    if (value == null || Number.isNaN(value)) return "na";
    if (typeof value === "number" && Number.isFinite(value)) {
        if (Number.isInteger(value)) return String(value);
        return String(Math.round(value * 10 ** digits) / 10 ** digits);
    }
    return String(value);
}

function compactSkillModel(skillModel = {}) {
    const overall = skillModel.overall || {};
    const historical = skillModel.historical || {};
    const firstTry = skillModel.firstTry || {};
    const contest = skillModel.contest || {};
    const practice = skillModel.practice || {};
    const zones = skillModel.zones || {};

    return {
        available: Boolean(skillModel.available),
        reason: skillModel.reason || null,
        ability: valueOrNa(overall.ability),
        scale: valueOrNa(overall.scale),
        se: valueOrNa(overall.standardError),
        confidence: overall.confidence || "none",
        n: valueOrNa(overall.n),
        effectiveN: valueOrNa(overall.effectiveN, 1),
        solveRate: valueOrNa(overall.solveRate),
        historicalAbility: valueOrNa(historical.ability),
        historicalSe: valueOrNa(historical.standardError),
        historicalConfidence: historical.confidence || "none",
        firstTryAbility: valueOrNa(firstTry.ability),
        firstTrySe: valueOrNa(firstTry.standardError),
        firstTryConfidence: firstTry.confidence || "none",
        contestAbility: valueOrNa(contest.ability),
        contestSe: valueOrNa(contest.standardError),
        contestConfidence: contest.confidence || "none",
        practiceAbility: valueOrNa(practice.ability),
        practiceSe: valueOrNa(practice.standardError),
        practiceConfidence: practice.confidence || "none",
        formDelta: valueOrNa(skillModel.formDelta, 1),
        contestVsPracticeDelta: valueOrNa(skillModel.contestVsPracticeDelta, 1),
        gapToCurrentRating: valueOrNa(skillModel.gapToCurrentRating, 1),
        comfortMaxRating: valueOrNa(zones.comfortMaxRating),
        stretchMinRating: valueOrNa(zones.stretchMinRating),
        stretchMaxRating: valueOrNa(zones.stretchMaxRating),
        dangerFromRating: valueOrNa(zones.dangerFromRating),
    };
}

function compactPlayer(player = {}) {
    return {
        handle: player.handle || null,
        rating: valueOrNa(player.rating),
        maxRating: valueOrNa(player.maxRating),
        rank: player.rank || null,
        maxRank: player.maxRank || null,
    };
}

function compactRatingHistory(history = {}) {
    if (!history.available) return { available: false };
    return {
        available: true,
        contests: valueOrNa(history.contests),
        currentRating: valueOrNa(history.currentRating),
        peakRating: valueOrNa(history.peakRating),
        lowestRating: valueOrNa(history.lowestRating),
        lastDelta: valueOrNa(history.lastDelta, 1),
        lastRank: valueOrNa(history.lastRank),
        deltaLast30Days: valueOrNa(history.deltaLast30Days, 1),
        deltaLast90Days: valueOrNa(history.deltaLast90Days, 1),
        averageDelta: valueOrNa(history.averageDelta, 1),
        volatilityLast10Contests: valueOrNa(history.volatilityLast10Contests, 1),
        trendPerContestLast10: valueOrNa(history.trendPerContestLast10, 1),
        bestRankLast10: valueOrNa(history.bestRankLast10),
        averageRankLast10: valueOrNa(history.averageRankLast10, 1),
        recentContests: (history.recentContests || [])
            .map((contest) => `${contest.contestId}:${contest.contestName}(rank ${contest.rank}, ${contest.delta >= 0 ? "+" : ""}${contest.delta} -> ${contest.newRating})`)
            .join("; "),
    };
}

function compactMomentum(momentum = {}) {
    return {
        daysSinceLastActivity: valueOrNa(momentum.daysSinceLastActivity, 1),
        submissionsLast30Days: valueOrNa(momentum.submissionsLast30Days),
        submissionsLast90Days: valueOrNa(momentum.submissionsLast90Days),
        submissionsLast180Days: valueOrNa(momentum.submissionsLast180Days),
        activeDaysLast90Days: valueOrNa(momentum.activeDaysLast90Days),
        submissionsPerWeekLast90Days: valueOrNa(momentum.submissionsPerWeekLast90Days, 1),
        solvedProblemsLast30Days: valueOrNa(momentum.solvedProblemsLast30Days),
        solvedProblemsLast90Days: valueOrNa(momentum.solvedProblemsLast90Days),
        currentStreakDays: valueOrNa(momentum.currentStreakDays),
        longestGapDays: valueOrNa(momentum.longestGapDays),
        recentFormDelta: valueOrNa(momentum.recentFormDelta, 1),
    };
}

function compactFailureModes(failureModes = {}) {
    const verdicts = (failureModes.byVerdict || [])
        .filter((entry) => entry.verdict !== "OK" && entry.verdict !== "SKIPPED")
        .map((entry) => `${entry.verdict}:${entry.count}`)
        .join(", ");

    return {
        totalSubmissions: valueOrNa(failureModes.totalSubmissions),
        acceptedSubmissions: valueOrNa(failureModes.acceptedSubmissions),
        failedSubmissions: valueOrNa(failureModes.failedSubmissions),
        failuresByVerdict: verdicts || "none",
        pretestFailures: valueOrNa(failureModes.pretestFailures),
        systemTestFailures: valueOrNa(failureModes.systemTestFailures),
        avgPassedTestsOnFailure: valueOrNa(failureModes.avgPassedTestsOnFailure, 2),
        medianPassedTestsOnFailure: valueOrNa(failureModes.medianPassedTestsOnFailure, 2),
    };
}

function compactLanguageProfile(languageProfile = {}) {
    return {
        primaryLanguage: languageProfile.primaryLanguage || null,
        languages: (languageProfile.languages || [])
            .map((entry) => `${entry.language}:${entry.submissions} submissions, ${valueOrNa(entry.acceptanceRate)} accepted`)
            .join("; "),
    };
}

function topList(entries = [], key, limit = 5) {
    return [...entries]
        .sort((a, b) => (b[key] || 0) - (a[key] || 0))
        .slice(0, limit)
        .map((entry) => `${entry.topic || entry.rating}:${entry.missing}`)
        .join(", ");
}

function compactTutorComparison(tutorComparison = {}) {
    return {
        tutorSolvedProblems: valueOrNa(tutorComparison.tutorSolvedProblems),
        commonSolvedProblems: valueOrNa(tutorComparison.commonSolvedProblems),
        coverage: valueOrNa(tutorComparison.coverage),
        newProblems: valueOrNa(tutorComparison.newProblems),
        previouslyFailedProblems: valueOrNa(tutorComparison.previouslyFailedProblems),
        neverAttemptedProblems: valueOrNa(tutorComparison.neverAttemptedProblems),
        largestRatingGaps: topList(tutorComparison.ratingGaps, "missing"),
        largestTopicGaps: topList(tutorComparison.topicGaps, "missing"),
        recommendedProblems: (tutorComparison.recommendedProblems || []).slice(0, 8).map((problem) => ({
            id: `${problem.contestId}${problem.index}`,
            name: problem.name,
            rating: problem.rating,
            topic: problem.topic,
            solveProbability: valueOrNa(problem.predictedSolveProbability),
            score: valueOrNa(problem.recommendationScore, 2),
            tutorAttempts: problem.tutorAttempts,
            globalSolvedCount: problem.globalSolvedCount,
            userAttempted: problem.userAttempted,
            userNearMiss: problem.userNearMiss,
            why: problem.reason,
        })),
    };
}

const RATING_HEADER = [
    "rating",
    "attempted",
    "solved",
    "failures",
    "firstTryRate",
    "nearMissRate",
    "avgAttemptsToAC",
    "contestSolvedCount",
    "contestAttemptCount",
    "practiceSolvedCount",
    "practiceAttemptCount",
    "practiceRescues",
    "dominantFailure",
    "observedSolveRate",
    "predictedSolveProbability",
];

function compactRatingTable(ratingProfile = []) {
    const rows = ratingProfile.map((row) => [
        row.rating,
        row.attempted,
        row.solved,
        row.failureSubmissions,
        valueOrNa(row.firstTryACRate),
        valueOrNa(row.nearMissRate),
        valueOrNa(row.avgAttemptsToAC, 2),
        row.contestSolved,
        row.contestAttempts,
        row.practiceSolved,
        row.practiceAttempts,
        row.practiceRescues,
        row.dominantFailureVerdict || "none",
        valueOrNa(row.solveRate),
        valueOrNa(row.predictedSolveProbability),
    ].join(","));

    return [RATING_HEADER.join(","), ...rows].join("\n");
}

const TOPIC_HEADER = [
    "topic",
    "attempted",
    "solved",
    "failures",
    "firstTryRate",
    "nearMissRate",
    "avgAttemptsToAC",
    "contestSolvedCount",
    "contestAttemptCount",
    "practiceSolvedCount",
    "practiceAttemptCount",
    "practiceRescues",
    "ability",
    "standardError",
    "confidence",
    "weaknessScore",
    "dominantFailure",
];

function compactTopicTable(topicProfile = []) {
    const rows = topicProfile.map((row) => [
        row.topic,
        row.attempted,
        row.solved,
        row.failureSubmissions,
        valueOrNa(row.firstTryACRate),
        valueOrNa(row.nearMissRate),
        valueOrNa(row.avgAttemptsToAC, 2),
        row.contestSolved,
        row.contestAttempts,
        row.practiceSolved,
        row.practiceAttempts,
        row.practiceRescues,
        valueOrNa(row.ability),
        valueOrNa(row.standardError),
        row.confidence || "none",
        valueOrNa(row.weaknessScore, 1),
        row.dominantFailureVerdict || "none",
    ].join(","));

    return [TOPIC_HEADER.join(","), ...rows].join("\n");
}

function compactDataQuality(dataQuality = {}) {
    return {
        submissions: valueOrNa(dataQuality.submissions),
        uniqueProblems: valueOrNa(dataQuality.uniqueProblems),
        solvedProblems: valueOrNa(dataQuality.solvedProblems),
        unsolvedProblems: valueOrNa(dataQuality.unsolvedProblems),
        attemptedInContest: valueOrNa(dataQuality.attemptedInContest),
        attemptedInPractice: valueOrNa(dataQuality.attemptedInPractice),
        practiceRescues: valueOrNa(dataQuality.practiceRescues),
        modelConfidence: dataQuality.modelConfidence || "none",
    };
}

module.exports = {
    compactSkillModel,
    compactPlayer,
    compactRatingHistory,
    compactMomentum,
    compactFailureModes,
    compactLanguageProfile,
    compactTutorComparison,
    compactRatingTable,
    compactTopicTable,
    compactDataQuality,
};
