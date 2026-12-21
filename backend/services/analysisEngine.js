const {
    TOPICS,
    ANALYSED_RATINGS,
    MIN_ANALYSED_RATING,
    MAX_ANALYSED_RATING,
} = require("../config/analysis");

const DAY_SECONDS = 24 * 60 * 60;
const RECENCY_HALF_LIFE_DAYS = Number(process.env.SKILL_RECENCY_HALF_LIFE_DAYS) || 180;
const MAX_STATES_PER_FIT = Number(process.env.SKILL_MAX_STATES_PER_FIT) || 4000;

// A small lapse term keeps one anomalous failure on an easy problem, or one
// lucky solve on a hard problem, from dominating a large sample. Without it,
// three failures among hundreds of easy solves can pull a topic's ability
// below the player's overall estimate and fabricate a weakness.
const SOLVE_LAPSE = clamp(Number(process.env.SKILL_SOLVE_LAPSE ?? 0.02), 0, 0.1);

// The skill curve can extend beyond the analysed 800-3500 bands so that
// high-rated players still get a usable stretch/danger zone.
const SOLVE_CURVE_RATINGS = [];
for (let rating = MIN_ANALYSED_RATING; rating <= 5000; rating += 100) {
    SOLVE_CURVE_RATINGS.push(rating);
}

const FAILURE_VERDICTS = new Set([
    "WRONG_ANSWER",
    "TIME_LIMIT_EXCEEDED",
    "MEMORY_LIMIT_EXCEEDED",
    "RUNTIME_ERROR",
    "COMPILATION_ERROR",
]);

const SYSTEM_TEST_FAILURES = new Set([
    "WRONG_ANSWER",
    "TIME_LIMIT_EXCEEDED",
    "MEMORY_LIMIT_EXCEEDED",
    "RUNTIME_ERROR",
]);

function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
}

function round(value, digits = 0) {
    if (!Number.isFinite(value)) return null;
    const factor = 10 ** digits;
    return Math.round(value * factor) / factor;
}

function sigmoid(value) {
    if (value >= 0) {
        const exp = Math.exp(-value);
        return 1 / (1 + exp);
    }
    const exp = Math.exp(value);
    return exp / (1 + exp);
}

/**
 * Probability of solving a problem of the given rating under the 1PL model.
 * The lapse term bounds the curve away from 0 and 1 so a single surprising
 * result cannot dwarf hundreds of consistent ones.
 */
function solveProbability(theta, rating, scale, lapse = SOLVE_LAPSE) {
    const base = sigmoid((theta - rating) / scale);
    return lapse + (1 - 2 * lapse) * base;
}

function mean(values) {
    if (!values.length) return null;
    return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function median(values) {
    if (!values.length) return null;
    const sorted = [...values].sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    if (sorted.length % 2) return sorted[middle];
    return (sorted[middle - 1] + sorted[middle]) / 2;
}

function stddev(values) {
    if (values.length < 2) return null;
    const average = mean(values);
    const variance = values.reduce((sum, value) => sum + (value - average) ** 2, 0) / values.length;
    return Math.sqrt(variance);
}

function problemKey(contestId, index) {
    return `${contestId}-${index}`;
}

function isRatedProgrammingProblem(problem) {
    return Boolean(
        problem &&
            problem.type === "PROGRAMMING" &&
            Number.isFinite(Number(problem.rating)) &&
            Number(problem.rating) >= MIN_ANALYSED_RATING &&
            Number(problem.rating) <= MAX_ANALYSED_RATING
    );
}

function normaliseSubmissions(submissions = []) {
    const events = [];

    for (const submission of submissions) {
        const problem = submission?.problem;
        if (!isRatedProgrammingProblem(problem)) continue;

        const contestId = problem.contestId ?? submission.contestId;
        const index = problem.index;
        const rating = Number(problem.rating);
        const participantType = submission.author?.participantType || "UNKNOWN";

        events.push({
            id: submission.id,
            contestId,
            index,
            key: problemKey(contestId, index),
            name: problem.name,
            rating,
            tags: Array.isArray(problem.tags) ? problem.tags : [],
            points: problem.points ?? null,
            createdAt: Number(submission.creationTimeSeconds) || 0,
            relativeTimeSeconds: Number(submission.relativeTimeSeconds) || 0,
            participantType,
            isContest: participantType === "CONTESTANT",
            language: submission.programmingLanguage || "UNKNOWN",
            verdict: submission.verdict || "UNKNOWN",
            testset: submission.testset || "UNKNOWN",
            passedTests: Number(submission.passedTestCount) || 0,
            timeMs: Number(submission.timeConsumedMillis) || 0,
            memoryBytes: Number(submission.memoryConsumedBytes) || 0,
            isAC: submission.verdict === "OK",
        });
    }

    return events.sort((a, b) => a.createdAt - b.createdAt);
}

function buildProblemStates(events = []) {
    const groups = new Map();

    for (const event of events) {
        if (!groups.has(event.key)) groups.set(event.key, []);
        groups.get(event.key).push(event);
    }

    const nowSeconds = Date.now() / 1000;
    const states = [];

    for (const [key, submissions] of groups) {
        submissions.sort((a, b) => a.createdAt - b.createdAt);

        const first = submissions[0];
        const last = submissions[submissions.length - 1];
        const accepted = submissions.filter((submission) => submission.isAC);
        const solved = accepted.length > 0;
        const firstAccepted = accepted[0] || null;
        const acceptedIndex = firstAccepted ? submissions.indexOf(firstAccepted) : -1;
        const attemptsToAC = acceptedIndex >= 0 ? acceptedIndex + 1 : null;
        const firstTryAC = attemptsToAC === 1;

        const contestSubmissions = submissions.filter((submission) => submission.isContest);
        const practiceSubmissions = submissions.filter((submission) => !submission.isContest);
        const contestSolved = contestSubmissions.some((submission) => submission.isAC);
        const practiceSolved = practiceSubmissions.some((submission) => submission.isAC);

        const verdictCounts = {};
        for (const submission of submissions) {
            verdictCounts[submission.verdict] = (verdictCounts[submission.verdict] || 0) + 1;
        }
        const dominantVerdict = Object.entries(verdictCounts)
            .sort((a, b) => b[1] - a[1])[0]?.[0] || null;

        const systemTestFailures = submissions.filter(
            (submission) =>
                !submission.isAC &&
                String(submission.testset).startsWith("TESTS") &&
                SYSTEM_TEST_FAILURES.has(submission.verdict)
        );

        const daysSinceLastAttempt = Math.max(0, (nowSeconds - last.createdAt) / DAY_SECONDS);
        const recencyWeight = Math.exp(-daysSinceLastAttempt / RECENCY_HALF_LIFE_DAYS);

        const acceptedWithTime = accepted.filter((submission) => submission.timeMs > 0);
        const fastestAccepted = acceptedWithTime.sort((a, b) => a.timeMs - b.timeMs)[0] || null;

        states.push({
            key,
            contestId: first.contestId,
            index: first.index,
            name: first.name,
            rating: first.rating,
            tags: first.tags,
            points: first.points,
            firstAttemptAt: first.createdAt,
            lastAttemptAt: last.createdAt,
            attempts: submissions.length,
            solved,
            // Binary outcomes consumed by the 1PL skill model. A problem is a
            // success when it was eventually accepted.
            outcome: solved ? 1 : 0,
            firstTryAC,
            firstTryOutcome: firstTryAC ? 1 : 0,
            contestOutcome: contestSolved ? 1 : 0,
            practiceOutcome: practiceSolved ? 1 : 0,
            attemptsToAC,
            attemptsBeforeAC: attemptsToAC ? attemptsToAC - 1 : null,
            acAt: firstAccepted?.createdAt || null,
            acceptedSubmissionId: firstAccepted?.id || null,
            verdictCounts,
            dominantVerdict,
            lastVerdict: last.verdict,
            lastTestset: last.testset,
            maxPassedTests: Math.max(...submissions.map((submission) => submission.passedTests)),
            lastPassedTests: last.passedTests,
            systemTestFailures: systemTestFailures.length,
            nearMiss: !solved && systemTestFailures.length > 0,
            contestAttempts: contestSubmissions.length,
            practiceAttempts: practiceSubmissions.length,
            attemptedInContest: contestSubmissions.length > 0,
            attemptedInPractice: practiceSubmissions.length > 0,
            contestSolved,
            practiceSolved,
            solvedOnlyInPractice: !contestSolved && practiceSolved,
            failedInContestThenSolvedInPractice:
                contestSubmissions.length > 0 && !contestSolved && practiceSolved,
            bestAcceptedTimeMs: fastestAccepted?.timeMs ?? null,
            bestAcceptedMemoryBytes: fastestAccepted?.memoryBytes ?? null,
            languages: [...new Set(submissions.map((submission) => submission.language))],
            daysSinceLastAttempt: round(daysSinceLastAttempt, 1),
            recencyWeight,
            uniformWeight: 1,
        });
    }

    return states.sort((a, b) => b.lastAttemptAt - a.lastAttemptAt);
}

function weightedLogLikelihood(states, theta, scale, options, outcomeKey, weightKey) {
    let logLikelihood = 0;

    for (const state of states) {
        const outcome = Number(state[outcomeKey]);
        const weight = Number(state[weightKey]) || 0;
        if (!weight) continue;

        const probability = clamp(
            solveProbability(theta, state.rating, scale),
            1e-6,
            1 - 1e-6
        );
        logLikelihood += weight * (
            outcome * Math.log(probability) +
            (1 - outcome) * Math.log(1 - probability)
        );
    }

    if (Number.isFinite(options.priorTheta) && options.priorSd > 0) {
        logLikelihood -= 0.5 * ((theta - options.priorTheta) / options.priorSd) ** 2;
    }
    if (Number.isFinite(options.priorScale) && options.priorScaleSd > 0 && !options.fixedScale) {
        logLikelihood -= 0.5 * ((scale - options.priorScale) / options.priorScaleSd) ** 2;
    }

    return logLikelihood;
}

function confidenceForSample(n, standardError) {
    if (n >= 40 && standardError != null && standardError <= 80) return "high";
    if (n >= 15 && standardError != null && standardError <= 160) return "medium";
    return "low";
}

/**
 * Fit a 1-parameter logistic (Rasch-style) model where Codeforces problem
 * rating is the item difficulty:
 *
 *   P(solve problem of rating R) = lapse + (1 - 2*lapse)*sigmoid((ability-R)/scale)
 *
 * A weak prior around the player's current rating keeps small or one-sided
 * samples from producing absurd abilities, and the lapse term keeps isolated
 * surprises from dominating the fit.
 */
function fitAbility(states, options = {}) {
    const outcomeKey = options.outcomeKey || "outcome";
    const weightKey = options.weightKey || "recencyWeight";
    const usable = states
        .filter((state) => state.rating && state[outcomeKey] != null && Number(state[weightKey]) > 0)
        .slice(0, MAX_STATES_PER_FIT);

    if (usable.length < (options.minN ?? 6)) return null;

    const priorTheta = Number.isFinite(options.priorTheta) ? options.priorTheta : 1400;
    const priorSd = options.priorSd ?? 500;
    const priorScale = options.priorScale ?? 150;
    const priorScaleSd = options.priorScaleSd ?? 75;
    const thetaMin = options.thetaMin ?? 500;
    const thetaMax = options.thetaMax ?? 4000;
    const fixedScale = Number.isFinite(options.fixedScale) ? options.fixedScale : null;

    const fitOptions = { priorTheta, priorSd, priorScale, priorScaleSd, fixedScale };
    const scales = fixedScale ? [fixedScale] : [75, 100, 125, 150, 175, 200, 225, 250, 275, 300];

    let best = { theta: priorTheta, scale: fixedScale || priorScale, logLikelihood: -Infinity };

    for (const scale of scales) {
        for (let theta = thetaMin; theta <= thetaMax; theta += 20) {
            const logLikelihood = weightedLogLikelihood(
                usable, theta, scale, fitOptions, outcomeKey, weightKey
            );
            if (logLikelihood > best.logLikelihood) {
                best = { theta, scale, logLikelihood };
            }
        }
    }

    for (let theta = best.theta - 19; theta <= best.theta + 19; theta += 1) {
        const logLikelihood = weightedLogLikelihood(
            usable, theta, best.scale, fitOptions, outcomeKey, weightKey
        );
        if (logLikelihood > best.logLikelihood) {
            best = { theta, scale: best.scale, logLikelihood };
        }
    }

    let information = 0;
    let effectiveN = 0;
    for (const state of usable) {
        const weight = Number(state[weightKey]) || 0;
        const base = sigmoid((best.theta - state.rating) / best.scale);
        const probability = solveProbability(best.theta, state.rating, best.scale);
        const derivative = (1 - 2 * SOLVE_LAPSE) * base * (1 - base) / best.scale;
        information += weight * (derivative ** 2) / Math.max(probability * (1 - probability), 1e-9);
        effectiveN += weight;
    }

    // Fold the prior into the standard error. Without this, a topic where the
    // player solves almost everything has near-zero Fisher information and an
    // absurdly large error even when the prior is doing most of the work.
    const priorPrecision = options.priorSd > 0 ? 1 / (options.priorSd ** 2) : 0;
    const totalPrecision = information + priorPrecision;
    const standardError = totalPrecision > 0 ? 1 / Math.sqrt(totalPrecision) : null;
    const solved = usable.filter((state) => Number(state[outcomeKey]) === 1).length;

    return {
        method: "1PL logistic model with Codeforces rating as difficulty",
        ability: Math.round(best.theta),
        scale: best.scale,
        standardError: standardError ? Math.round(standardError) : null,
        n: usable.length,
        effectiveN: round(effectiveN, 1),
        solved,
        solveRate: round(solved / usable.length, 3),
        confidence: confidenceForSample(effectiveN, standardError),
    };
}

/**
 * Rating at which the model predicts the given solve probability. Computing
 * zones analytically avoids empty stretch bands when the fitted scale is
 * narrower than the 100-point solve curve.
 */
function ratingAtProbability(theta, scale, target) {
    const base = clamp(
        (target - SOLVE_LAPSE) / (1 - 2 * SOLVE_LAPSE),
        1e-4,
        1 - 1e-4
    );
    const logit = Math.log(base / (1 - base));
    return Math.round((theta - scale * logit) / 100) * 100;
}

function buildZones(theta, scale) {
    const comfortMaxRating = ratingAtProbability(theta, scale, 0.75);
    const stretchMinRating = ratingAtProbability(theta, scale, 0.65);
    const stretchMaxRating = Math.max(
        ratingAtProbability(theta, scale, 0.35),
        stretchMinRating + 100
    );
    const dangerFromRating = Math.max(
        ratingAtProbability(theta, scale, 0.2),
        stretchMaxRating + 100
    );

    return {
        comfortMaxRating,
        stretchMinRating,
        stretchMaxRating,
        dangerFromRating,
    };
}

function buildSkillModel(problemStates, profile = {}) {
    const usable = problemStates.filter((state) => state.rating && state.outcome != null);
    const priorTheta = Number(profile.rating) || 1400;

    const overall = fitAbility(usable, {
        priorTheta,
        priorSd: 600,
        priorScale: 150,
        priorScaleSd: 75,
        minN: 8,
    });

    if (!overall) {
        return {
            available: false,
            reason: "Not enough rated problem attempts to fit a skill model.",
            currentRating: profile.rating ?? null,
            maxRating: profile.maxRating ?? null,
        };
    }

    const historical = fitAbility(usable, {
        priorTheta: overall.ability,
        priorSd: 500,
        fixedScale: overall.scale,
        weightKey: "uniformWeight",
        minN: 8,
    });

    const firstTry = fitAbility(usable, {
        outcomeKey: "firstTryOutcome",
        priorTheta: overall.ability,
        priorSd: 400,
        fixedScale: overall.scale,
        minN: 10,
    });

    const contestStates = usable.filter((state) => state.attemptedInContest);
    const practiceStates = usable.filter((state) => state.attemptedInPractice);

    const contest = fitAbility(contestStates, {
        outcomeKey: "contestOutcome",
        priorTheta: overall.ability,
        priorSd: 350,
        fixedScale: overall.scale,
        minN: 10,
    });
    const practice = fitAbility(practiceStates, {
        outcomeKey: "practiceOutcome",
        priorTheta: overall.ability,
        priorSd: 350,
        fixedScale: overall.scale,
        minN: 10,
    });

    const solveCurve = SOLVE_CURVE_RATINGS.map((rating) => ({
        rating,
        solveProbability: round(solveProbability(overall.ability, rating, overall.scale), 3),
    }));

    const currentRating = Number(profile.rating) || null;

    return {
        available: true,
        method: overall.method,
        currentRating,
        maxRating: profile.maxRating ?? null,
        overall,
        historical,
        firstTry,
        contest,
        practice,
        formDelta: historical ? overall.ability - historical.ability : null,
        contestVsPracticeDelta: contest && practice ? contest.ability - practice.ability : null,
        solveCurve,
        zones: buildZones(overall.ability, overall.scale),
        gapToCurrentRating: currentRating != null ? overall.ability - currentRating : null,
    };
}

function buildTopicProfile(problemStates, skillModel, profile = {}) {
    const overallAbility = skillModel?.overall?.ability ?? Number(profile.rating) ?? 1400;
    const scale = skillModel?.overall?.scale ?? 150;

    const topics = TOPICS.map((topic) => {
        const states = problemStates.filter((state) => state.tags.includes(topic));
        const attempted = states.length;
        const solvedStates = states.filter((state) => state.solved);
        const unsolvedStates = states.filter((state) => !state.solved);
        const solved = solvedStates.length;
        const firstTryAC = solvedStates.filter((state) => state.firstTryAC).length;
        const nearMiss = unsolvedStates.filter((state) => state.nearMiss).length;
        const attemptsToAC = solvedStates
            .map((state) => state.attemptsToAC)
            .filter((value) => Number.isFinite(value));
        const contestStates = states.filter((state) => state.attemptedInContest);
        const practiceStates = states.filter((state) => state.attemptedInPractice);
        const contestSolved = contestStates.filter((state) => state.contestSolved).length;
        const practiceSolved = practiceStates.filter((state) => state.practiceSolved).length;

        const abilityFit = attempted >= 4
            ? fitAbility(states, {
                priorTheta: overallAbility,
                priorSd: 300,
                fixedScale: scale,
                minN: 4,
            })
            : null;

        const ability = abilityFit?.ability ?? null;
        const weaknessScore = ability != null ? overallAbility - ability : null;

        const failureCounts = {};
        for (const state of states) {
            for (const [verdict, count] of Object.entries(state.verdictCounts || {})) {
                if (verdict === "OK") continue;
                failureCounts[verdict] = (failureCounts[verdict] || 0) + count;
            }
        }
        const dominantFailure = Object.entries(failureCounts)
            .sort((a, b) => b[1] - a[1])[0] || null;

        return {
            topic,
            attempted,
            solved,
            unsolved: unsolvedStates.length,
            failureSubmissions: Object.values(failureCounts).reduce((sum, count) => sum + count, 0),
            dominantFailureVerdict: dominantFailure?.[0] ?? null,
            dominantFailureCount: dominantFailure?.[1] ?? 0,
            solveRate: attempted ? round(solved / attempted, 3) : null,
            firstTryACCount: firstTryAC,
            firstTryACRate: solved ? round(firstTryAC / solved, 3) : null,
            nearMissCount: nearMiss,
            nearMissRate: attempted ? round(nearMiss / attempted, 3) : null,
            avgAttemptsToAC: attemptsToAC.length ? round(mean(attemptsToAC), 2) : null,
            contestAttempts: contestStates.length,
            contestSolved,
            contestSolveRate: contestStates.length ? round(contestSolved / contestStates.length, 3) : null,
            practiceAttempts: practiceStates.length,
            practiceSolved,
            practiceSolveRate: practiceStates.length ? round(practiceSolved / practiceStates.length, 3) : null,
            practiceRescues: states.filter((state) => state.failedInContestThenSolvedInPractice).length,
            ability,
            standardError: abilityFit?.standardError ?? null,
            confidence: abilityFit?.confidence ?? "none",
            weaknessScore,
            lastAttemptAt: states.length
                ? Math.max(...states.map((state) => state.lastAttemptAt))
                : null,
            dominantVerdict: states.length
                ? Object.entries(
                    states.reduce((counts, state) => {
                        if (state.dominantVerdict) {
                            counts[state.dominantVerdict] = (counts[state.dominantVerdict] || 0) + 1;
                        }
                        return counts;
                    }, {})
                ).sort((a, b) => b[1] - a[1])[0]?.[0] || null
                : null,
        };
    });

    const ranked = topics
        .filter((topic) => topic.ability != null)
        .sort((a, b) => b.weaknessScore - a.weaknessScore);

    ranked.forEach((topic, index) => {
        const entry = topics.find((candidate) => candidate.topic === topic.topic);
        if (entry) entry.weaknessRank = index + 1;
    });

    return topics;
}

function buildRatingProfile(problemStates, skillModel) {
    const overallAbility = skillModel?.overall?.ability ?? null;
    const scale = skillModel?.overall?.scale ?? 150;

    return ANALYSED_RATINGS.map((rating) => {
        const states = problemStates.filter((state) => state.rating === rating);
        const solvedStates = states.filter((state) => state.solved);
        const unsolvedStates = states.filter((state) => !state.solved);
        const firstTryAC = solvedStates.filter((state) => state.firstTryAC).length;
        const nearMiss = unsolvedStates.filter((state) => state.nearMiss).length;
        const attemptsToAC = solvedStates
            .map((state) => state.attemptsToAC)
            .filter((value) => Number.isFinite(value));
        const contestStates = states.filter((state) => state.attemptedInContest);
        const practiceStates = states.filter((state) => state.attemptedInPractice);

        const failureCounts = {};
        for (const state of states) {
            for (const [verdict, count] of Object.entries(state.verdictCounts || {})) {
                if (verdict === "OK") continue;
                failureCounts[verdict] = (failureCounts[verdict] || 0) + count;
            }
        }
        const dominantFailure = Object.entries(failureCounts)
            .sort((a, b) => b[1] - a[1])[0] || null;

        return {
            rating,
            attempted: states.length,
            solved: solvedStates.length,
            unsolved: unsolvedStates.length,
            failureSubmissions: Object.values(failureCounts).reduce((sum, count) => sum + count, 0),
            dominantFailureVerdict: dominantFailure?.[0] ?? null,
            dominantFailureCount: dominantFailure?.[1] ?? 0,
            solveRate: states.length ? round(solvedStates.length / states.length, 3) : null,
            firstTryACCount: firstTryAC,
            firstTryACRate: solvedStates.length ? round(firstTryAC / solvedStates.length, 3) : null,
            nearMissCount: nearMiss,
            nearMissRate: states.length ? round(nearMiss / states.length, 3) : null,
            avgAttemptsToAC: attemptsToAC.length ? round(mean(attemptsToAC), 2) : null,
            contestAttempts: contestStates.length,
            contestSolved: contestStates.filter((state) => state.contestSolved).length,
            practiceAttempts: practiceStates.length,
            practiceSolved: practiceStates.filter((state) => state.practiceSolved).length,
            practiceRescues: states.filter((state) => state.failedInContestThenSolvedInPractice).length,
            predictedSolveProbability: overallAbility != null
                ? round(solveProbability(overallAbility, rating, scale), 3)
                : null,
        };
    });
}

function buildFailureModes(events) {
    const total = events.length;
    const byVerdict = {};
    const byTestset = {};

    for (const event of events) {
        byVerdict[event.verdict] = (byVerdict[event.verdict] || 0) + 1;
        byTestset[event.testset] = (byTestset[event.testset] || 0) + 1;
    }

    const failures = events.filter((event) => !event.isAC);
    const systemTestFailures = failures.filter(
        (event) =>
            String(event.testset).startsWith("TESTS") &&
            SYSTEM_TEST_FAILURES.has(event.verdict)
    );
    const pretestFailures = failures.filter((event) => event.testset === "PRETESTS");
    const passedTests = failures.map((event) => event.passedTests);

    const verdictStats = Object.entries(byVerdict)
        .map(([verdict, count]) => ({
            verdict,
            count,
            share: total ? round(count / total, 3) : null,
        }))
        .sort((a, b) => b.count - a.count);

    return {
        totalSubmissions: total,
        acceptedSubmissions: events.filter((event) => event.isAC).length,
        failedSubmissions: failures.length,
        byVerdict: verdictStats,
        byTestset: Object.entries(byTestset).map(([testset, count]) => ({
            testset,
            count,
            share: total ? round(count / total, 3) : null,
        })),
        pretestFailures: pretestFailures.length,
        systemTestFailures: systemTestFailures.length,
        nearMissSubmissions: systemTestFailures.length,
        avgPassedTestsOnFailure: passedTests.length ? round(mean(passedTests), 2) : null,
        medianPassedTestsOnFailure: passedTests.length ? round(median(passedTests), 2) : null,
        failureVerdicts: [...FAILURE_VERDICTS],
    };
}

function buildMomentum(events, problemStates, skillModel) {
    const now = Date.now() / 1000;
    const last30 = events.filter((event) => now - event.createdAt <= 30 * DAY_SECONDS);
    const last90 = events.filter((event) => now - event.createdAt <= 90 * DAY_SECONDS);
    const last180 = events.filter((event) => now - event.createdAt <= 180 * DAY_SECONDS);

    const activeDays90 = new Set(last90.map((event) => Math.floor(event.createdAt / DAY_SECONDS)));
    const activeDayNumbers = [...new Set(events.map((event) => Math.floor(event.createdAt / DAY_SECONDS)))].sort((a, b) => a - b);

    let longestGapDays = 0;
    for (let index = 1; index < activeDayNumbers.length; index += 1) {
        longestGapDays = Math.max(longestGapDays, activeDayNumbers[index] - activeDayNumbers[index - 1]);
    }
    if (activeDayNumbers.length) {
        const today = Math.floor(now / DAY_SECONDS);
        longestGapDays = Math.max(longestGapDays, today - activeDayNumbers[activeDayNumbers.length - 1]);
    }

    const today = Math.floor(now / DAY_SECONDS);
    const activeDaySet = new Set(activeDayNumbers);
    let currentStreakDays = 0;
    for (let day = today; day >= 0 && activeDaySet.has(day); day -= 1) {
        currentStreakDays += 1;
    }

    const lastActivityAt = events.length ? events[events.length - 1].createdAt : null;
    const solvedLast30 = problemStates.filter(
        (state) => state.acAt && now - state.acAt <= 30 * DAY_SECONDS
    ).length;
    const solvedLast90 = problemStates.filter(
        (state) => state.acAt && now - state.acAt <= 90 * DAY_SECONDS
    ).length;

    return {
        lastActivityAt,
        daysSinceLastActivity: lastActivityAt ? round((now - lastActivityAt) / DAY_SECONDS, 1) : null,
        submissionsLast30Days: last30.length,
        submissionsLast90Days: last90.length,
        submissionsLast180Days: last180.length,
        activeDaysLast90Days: activeDays90.size,
        submissionsPerWeekLast90Days: round(last90.length / (90 / 7), 1),
        solvedProblemsLast30Days: solvedLast30,
        solvedProblemsLast90Days: solvedLast90,
        currentStreakDays,
        longestGapDays,
        recentFormDelta: skillModel?.formDelta ?? null,
    };
}

function buildRatingHistoryStats(ratingHistory, profile = {}) {
    if (!Array.isArray(ratingHistory) || !ratingHistory.length) {
        return {
            available: false,
            contests: 0,
            currentRating: profile.rating ?? null,
            peakRating: profile.maxRating ?? null,
        };
    }

    const history = [...ratingHistory].sort(
        (a, b) => a.ratingUpdateTimeSeconds - b.ratingUpdateTimeSeconds
    );
    const now = Date.now() / 1000;
    const last = history[history.length - 1];
    const deltas = history.map((entry) => entry.newRating - entry.oldRating);
    const recent = history.slice(-10);
    const recentDeltas = recent.map((entry) => entry.newRating - entry.oldRating);

    const current = last.newRating;
    const peak = Math.max(...history.map((entry) => entry.newRating));
    const lowest = Math.min(...history.map((entry) => entry.newRating));

    function deltaSince(days) {
        const cutoff = now - days * DAY_SECONDS;
        const previous = [...history].reverse().find(
            (entry) => entry.ratingUpdateTimeSeconds <= cutoff
        );
        return current - (previous ? previous.newRating : history[0].oldRating);
    }

    let trendSlope = null;
    if (recent.length >= 3) {
        const xs = recent.map((_, index) => index);
        const ys = recent.map((entry) => entry.newRating);
        const xMean = mean(xs);
        const yMean = mean(ys);
        const numerator = xs.reduce(
            (sum, x, index) => sum + (x - xMean) * (ys[index] - yMean),
            0
        );
        const denominator = xs.reduce((sum, x) => sum + (x - xMean) ** 2, 0);
        trendSlope = denominator ? round(numerator / denominator, 1) : null;
    }

    return {
        available: true,
        contests: history.length,
        currentRating: current,
        peakRating: peak,
        lowestRating: lowest,
        lastDelta: last.newRating - last.oldRating,
        lastRank: last.rank,
        deltaLast30Days: deltaSince(30),
        deltaLast90Days: deltaSince(90),
        averageDelta: round(mean(deltas), 1),
        volatilityLast10Contests: round(stddev(recentDeltas), 1),
        trendPerContestLast10: trendSlope,
        bestRankLast10: Math.min(...recent.map((entry) => entry.rank)),
        averageRankLast10: round(mean(recent.map((entry) => entry.rank)), 1),
        recentContests: recent.slice(-5).map((entry) => ({
            contestId: entry.contestId,
            contestName: entry.contestName,
            rank: entry.rank,
            delta: entry.newRating - entry.oldRating,
            newRating: entry.newRating,
            ratingUpdateTimeSeconds: entry.ratingUpdateTimeSeconds,
        })),
    };
}

function buildLanguageProfile(events) {
    const byLanguage = new Map();

    for (const event of events) {
        if (!byLanguage.has(event.language)) {
            byLanguage.set(event.language, { language: event.language, submissions: 0, accepted: 0 });
        }
        const entry = byLanguage.get(event.language);
        entry.submissions += 1;
        if (event.isAC) entry.accepted += 1;
    }

    const languages = [...byLanguage.values()]
        .map((entry) => ({
            ...entry,
            acceptanceRate: entry.submissions ? round(entry.accepted / entry.submissions, 3) : null,
        }))
        .sort((a, b) => b.submissions - a.submissions);

    return {
        primaryLanguage: languages[0]?.language ?? null,
        languageCount: languages.length,
        languages: languages.slice(0, 5),
    };
}

function pickRecommendationTopic(state, topicProfile) {
    const knownTags = state.tags.filter((tag) => TOPICS.includes(tag));
    if (!knownTags.length) return null;

    const ranked = knownTags
        .map((topic) => ({
            topic,
            weaknessScore: topicProfile.find((entry) => entry.topic === topic)?.weaknessScore ?? 0,
        }))
        .sort((a, b) => b.weaknessScore - a.weaknessScore);

    return ranked[0]?.topic ?? knownTags[0];
}

function rankPracticeProblems({
    userStates,
    tutorStates,
    skillModel,
    topicProfile,
    problemsetMetadata,
}) {
    const userByKey = new Map(userStates.map((state) => [state.key, state]));
    const overallAbility = skillModel?.overall?.ability ?? 1400;
    const scale = skillModel?.overall?.scale ?? 150;

    const solvedCounts = [];
    if (problemsetMetadata?.byKey) {
        for (const problem of problemsetMetadata.byKey.values()) {
            if (problem.solvedCount) solvedCounts.push(problem.solvedCount);
        }
    }
    const maxSolvedCount = solvedCounts.length ? Math.max(...solvedCounts) : null;

    const candidates = tutorStates
        .filter((state) => state.solved && !userByKey.get(state.key)?.solved)
        .map((tutorState) => {
            const userState = userByKey.get(tutorState.key);
            const topic = pickRecommendationTopic(tutorState, topicProfile);
            const topicEntry = topic
                ? topicProfile.find((entry) => entry.topic === topic)
                : null;
            const topicAbility = topicEntry?.ability ?? overallAbility;
            const predictedSolveProbability = solveProbability(topicAbility, tutorState.rating, scale);
            const targetScore = Math.exp(
                -((predictedSolveProbability - 0.55) ** 2) / (2 * 0.18 ** 2)
            );
            const weaknessScore = topicEntry?.weaknessScore ?? 0;
            const weaknessNormalised = clamp(weaknessScore / 300, 0, 1);
            const previouslyFailed = userState && !userState.solved ? 1 : 0;
            const nearMiss = userState?.nearMiss ? 1 : 0;
            const freshness = userState ? 0 : 1;
            const tutorEffort = clamp((tutorState.attempts - 1) / 4, 0, 1);
            const globalSolvedCount = problemsetMetadata?.byKey?.get(tutorState.key)?.solvedCount ?? null;
            const globalScore = globalSolvedCount != null && maxSolvedCount
                ? clamp(Math.log1p(globalSolvedCount) / Math.log1p(maxSolvedCount), 0, 1)
                : 0.5;

            const score =
                0.40 * targetScore +
                0.20 * weaknessNormalised +
                0.15 * previouslyFailed +
                0.10 * nearMiss +
                0.07 * tutorEffort +
                0.04 * globalScore +
                0.04 * freshness;

            const reasons = [];
            if (predictedSolveProbability >= 0.40 && predictedSolveProbability <= 0.70) {
                reasons.push("in your target difficulty band");
            }
            if (weaknessNormalised >= 0.25 && topic) {
                reasons.push(`targets your ${topic} gap`);
            }
            if (previouslyFailed) reasons.push("you already attempted it without solving");
            if (nearMiss) reasons.push("you were close on a previous attempt");
            if (tutorEffort >= 0.5) reasons.push("the tutor needed several attempts, so it is instructive");
            if (!reasons.length) reasons.push("adds diversity to your next practice block");

            return {
                key: tutorState.key,
                contestId: tutorState.contestId,
                index: tutorState.index,
                name: tutorState.name,
                rating: tutorState.rating,
                tags: tutorState.tags,
                topic,
                predictedSolveProbability: round(predictedSolveProbability, 3),
                recommendationScore: round(score, 4),
                tutorAttempts: tutorState.attempts,
                tutorSolved: tutorState.solved,
                tutorFirstTryAC: tutorState.firstTryAC,
                globalSolvedCount,
                userAttempted: Boolean(userState),
                userSolved: Boolean(userState?.solved),
                userNearMiss: Boolean(userState?.nearMiss),
                reason: reasons.join("; "),
            };
        })
        .sort((a, b) => b.recommendationScore - a.recommendationScore);

    // Greedy diversity selection: avoid 20 near-identical problems.
    const selected = [];
    const topicCounts = new Map();
    const ratingCounts = new Map();

    for (const candidate of candidates) {
        if (selected.length >= 20) break;
        const topicCount = topicCounts.get(candidate.topic) || 0;
        const ratingCount = ratingCounts.get(candidate.rating) || 0;
        if (topicCount >= 4 || ratingCount >= 4) continue;

        selected.push(candidate);
        topicCounts.set(candidate.topic, topicCount + 1);
        ratingCounts.set(candidate.rating, ratingCount + 1);
    }

    if (selected.length < 20) {
        for (const candidate of candidates) {
            if (selected.length >= 20) break;
            if (!selected.includes(candidate)) selected.push(candidate);
        }
    }

    return selected;
}

function buildTutorComparison({
    userStates,
    tutorStates,
    skillModel,
    topicProfile,
    problemsetMetadata,
}) {
    const userByKey = new Map(userStates.map((state) => [state.key, state]));
    const tutorSolvedStates = tutorStates.filter((state) => state.solved);
    const commonSolved = tutorSolvedStates.filter((state) => userByKey.get(state.key)?.solved);
    const newProblems = tutorSolvedStates.filter((state) => !userByKey.get(state.key)?.solved);
    const previouslyFailed = newProblems.filter((state) => {
        const userState = userByKey.get(state.key);
        return userState && !userState.solved;
    });
    const neverAttempted = newProblems.filter((state) => !userByKey.has(state.key));

    const ratingGaps = ANALYSED_RATINGS.map((rating) => {
        const tutorSolvedAtRating = tutorSolvedStates.filter((state) => state.rating === rating).length;
        const userSolvedAtRating = commonSolved.filter((state) => state.rating === rating).length;
        return {
            rating,
            tutorSolved: tutorSolvedAtRating,
            userSolved: userSolvedAtRating,
            missing: tutorSolvedAtRating - userSolvedAtRating,
        };
    }).filter((entry) => entry.tutorSolved > 0);

    const topicGaps = TOPICS.map((topic) => {
        const tutorSolvedInTopic = tutorSolvedStates.filter((state) => state.tags.includes(topic)).length;
        const userSolvedInTopic = commonSolved.filter((state) => state.tags.includes(topic)).length;
        return {
            topic,
            tutorSolved: tutorSolvedInTopic,
            userSolved: userSolvedInTopic,
            missing: tutorSolvedInTopic - userSolvedInTopic,
        };
    }).filter((entry) => entry.tutorSolved > 0);

    return {
        tutorSolvedProblems: tutorSolvedStates.length,
        commonSolvedProblems: commonSolved.length,
        coverage: tutorSolvedStates.length
            ? round(commonSolved.length / tutorSolvedStates.length, 3)
            : null,
        newProblems: newProblems.length,
        previouslyFailedProblems: previouslyFailed.length,
        neverAttemptedProblems: neverAttempted.length,
        ratingGaps,
        topicGaps,
        recommendedProblems: rankPracticeProblems({
            userStates,
            tutorStates,
            skillModel,
            topicProfile,
            problemsetMetadata,
        }),
    };
}

function summariseTopic(topic) {
    return {
        topic: topic.topic,
        ability: topic.ability ?? null,
        weaknessScore: topic.weaknessScore ?? null,
        weaknessRank: topic.weaknessRank ?? null,
        confidence: topic.confidence ?? "none",
        attempted: topic.attempted ?? 0,
        solved: topic.solved ?? 0,
        solveRate: topic.solveRate ?? null,
        firstTryACRate: topic.firstTryACRate ?? null,
        nearMissCount: topic.nearMissCount ?? 0,
        dominantFailureVerdict: topic.dominantFailureVerdict ?? null,
    };
}

function summariseBand(band) {
    if (!band) return null;
    return {
        rating: band.rating,
        attempted: band.attempted,
        solved: band.solved,
        solveRate: band.solveRate,
        nearMissCount: band.nearMissCount,
        dominantFailureVerdict: band.dominantFailureVerdict ?? null,
    };
}

/**
 * Build the compact payload consumed by the frontend analytics panel.
 *
 * The evidence object is intentionally rich for the AI prompt, but the UI only
 * needs the headline signals. Keeping this separate from the prompt formatter
 * lets both consumers evolve without leaking raw submission data to the client.
 */
function buildAnalyticsSummary(evidence = {}) {
    const skillModel = evidence.skillModel || {};
    const overall = skillModel.overall || {};
    const zones = skillModel.zones || {};
    const topicProfile = Array.isArray(evidence.topicProfile) ? evidence.topicProfile : [];
    const ratingProfile = Array.isArray(evidence.ratingProfile) ? evidence.ratingProfile : [];
    const momentum = evidence.momentum || {};
    const failureModes = evidence.failureModes || {};
    const tutorComparison = evidence.tutorComparison || {};
    const ratingHistory = evidence.ratingHistory || {};
    const languageProfile = evidence.languageProfile || {};
    const dataQuality = evidence.dataQuality || {};
    const player = evidence.player || {};

    const attemptedTopics = topicProfile.filter((topic) => topic.attempted > 0);
    const ratedTopics = attemptedTopics.filter((topic) => topic.ability != null);
    const rankedTopics = [...ratedTopics].sort(
        (a, b) => (b.weaknessScore ?? 0) - (a.weaknessScore ?? 0)
    );
    // Split the ranked list so the weakest and strongest topics never overlap.
    // With a small number of topics both panels still get a signal.
    const weakTopicCount = Math.min(5, Math.ceil(rankedTopics.length / 2));
    const strongTopicCount = Math.min(5, rankedTopics.length - weakTopicCount);
    const weakTopics = rankedTopics.slice(0, weakTopicCount);
    const strongTopics = [...rankedTopics].reverse().slice(0, strongTopicCount);

    const activeBands = ratingProfile.filter((band) => band.attempted > 0);
    const rankedBands = activeBands.filter((band) => band.attempted >= 3);
    const strongestBand = [...rankedBands]
        .sort((a, b) => (b.solveRate ?? 0) - (a.solveRate ?? 0))[0] || null;
    const weakestBand = [...rankedBands]
        .sort((a, b) => (a.solveRate ?? 0) - (b.solveRate ?? 0))[0] || null;

    const failuresByVerdict = (failureModes.byVerdict || [])
        .filter((entry) => entry.verdict !== "OK" && entry.verdict !== "SKIPPED")
        .slice(0, 6)
        .map((entry) => ({
            verdict: entry.verdict,
            count: entry.count,
            share: entry.share,
        }));

    const solveCurve = (skillModel.solveCurve || [])
        .filter((point) => point.rating >= MIN_ANALYSED_RATING && point.rating <= MAX_ANALYSED_RATING)
        .map((point) => ({
            rating: point.rating,
            probability: point.solveProbability,
        }));

    const topGaps = (entries = [], label) => [...entries]
        .filter((entry) => entry.missing > 0)
        .sort((a, b) => b.missing - a.missing)
        .slice(0, 5)
        .map((entry) => ({
            [label]: entry[label],
            tutorSolved: entry.tutorSolved,
            userSolved: entry.userSolved,
            missing: entry.missing,
        }));

    return {
        version: evidence.version || "skill-v1",
        generatedAt: evidence.generatedAt || null,
        player: {
            handle: player.handle ?? null,
            rating: player.rating ?? null,
            maxRating: player.maxRating ?? null,
            rank: player.rank ?? null,
            maxRank: player.maxRank ?? null,
        },
        skill: {
            available: Boolean(skillModel.available),
            reason: skillModel.reason ?? null,
            ability: overall.ability ?? null,
            scale: overall.scale ?? null,
            standardError: overall.standardError ?? null,
            confidence: overall.confidence ?? "none",
            sampleSize: overall.n ?? 0,
            solveRate: overall.solveRate ?? null,
            currentRating: skillModel.currentRating ?? null,
            maxRating: skillModel.maxRating ?? null,
            gapToCurrentRating: skillModel.gapToCurrentRating ?? null,
            formDelta: skillModel.formDelta ?? null,
            historicalAbility: skillModel.historical?.ability ?? null,
            firstTryAbility: skillModel.firstTry?.ability ?? null,
            contestAbility: skillModel.contest?.ability ?? null,
            practiceAbility: skillModel.practice?.ability ?? null,
            contestVsPracticeDelta: skillModel.contestVsPracticeDelta ?? null,
            zones: {
                comfortMaxRating: zones.comfortMaxRating ?? null,
                stretchMinRating: zones.stretchMinRating ?? null,
                stretchMaxRating: zones.stretchMaxRating ?? null,
                dangerFromRating: zones.dangerFromRating ?? null,
            },
            solveCurve,
        },
        momentum: {
            daysSinceLastActivity: momentum.daysSinceLastActivity ?? null,
            submissionsLast30Days: momentum.submissionsLast30Days ?? 0,
            submissionsLast90Days: momentum.submissionsLast90Days ?? 0,
            submissionsPerWeekLast90Days: momentum.submissionsPerWeekLast90Days ?? null,
            solvedProblemsLast30Days: momentum.solvedProblemsLast30Days ?? 0,
            solvedProblemsLast90Days: momentum.solvedProblemsLast90Days ?? 0,
            currentStreakDays: momentum.currentStreakDays ?? 0,
            longestGapDays: momentum.longestGapDays ?? 0,
            recentFormDelta: momentum.recentFormDelta ?? null,
        },
        failureModes: {
            totalSubmissions: failureModes.totalSubmissions ?? 0,
            acceptedSubmissions: failureModes.acceptedSubmissions ?? 0,
            failedSubmissions: failureModes.failedSubmissions ?? 0,
            byVerdict: failuresByVerdict,
            pretestFailures: failureModes.pretestFailures ?? 0,
            systemTestFailures: failureModes.systemTestFailures ?? 0,
            avgPassedTestsOnFailure: failureModes.avgPassedTestsOnFailure ?? null,
        },
        topicSignals: {
            weakest: weakTopics.map(summariseTopic),
            strongest: strongTopics.map(summariseTopic),
            attemptedTopics: attemptedTopics.length,
        },
        ratingBands: {
            strongest: summariseBand(strongestBand),
            weakest: summariseBand(weakestBand),
            activeBands: activeBands.length,
        },
        tutor: {
            tutorSolvedProblems: tutorComparison.tutorSolvedProblems ?? 0,
            commonSolvedProblems: tutorComparison.commonSolvedProblems ?? 0,
            coverage: tutorComparison.coverage ?? null,
            newProblems: tutorComparison.newProblems ?? 0,
            previouslyFailedProblems: tutorComparison.previouslyFailedProblems ?? 0,
            neverAttemptedProblems: tutorComparison.neverAttemptedProblems ?? 0,
            ratingGaps: topGaps(tutorComparison.ratingGaps, "rating"),
            topicGaps: topGaps(tutorComparison.topicGaps, "topic"),
        },
        ratingHistory: {
            available: Boolean(ratingHistory.available),
            contests: ratingHistory.contests ?? 0,
            currentRating: ratingHistory.currentRating ?? null,
            peakRating: ratingHistory.peakRating ?? null,
            lastDelta: ratingHistory.lastDelta ?? null,
            deltaLast30Days: ratingHistory.deltaLast30Days ?? null,
            deltaLast90Days: ratingHistory.deltaLast90Days ?? null,
            averageDelta: ratingHistory.averageDelta ?? null,
            volatilityLast10Contests: ratingHistory.volatilityLast10Contests ?? null,
            trendPerContestLast10: ratingHistory.trendPerContestLast10 ?? null,
        },
        language: {
            primaryLanguage: languageProfile.primaryLanguage ?? null,
            languages: (languageProfile.languages || []).slice(0, 3).map((entry) => ({
                language: entry.language,
                submissions: entry.submissions,
                acceptanceRate: entry.acceptanceRate,
            })),
        },
        recommendedProblems: (tutorComparison.recommendedProblems || []).slice(0, 8).map((problem) => ({
            key: problem.key,
            contestId: problem.contestId,
            index: problem.index,
            name: problem.name,
            rating: problem.rating,
            topic: problem.topic,
            predictedSolveProbability: problem.predictedSolveProbability,
            recommendationScore: problem.recommendationScore,
            reason: problem.reason,
            userAttempted: Boolean(problem.userAttempted),
            userNearMiss: Boolean(problem.userNearMiss),
            globalSolvedCount: problem.globalSolvedCount ?? null,
            tutorAttempts: problem.tutorAttempts ?? null,
        })),
        dataQuality: {
            submissions: dataQuality.submissions ?? 0,
            uniqueProblems: dataQuality.uniqueProblems ?? 0,
            solvedProblems: dataQuality.solvedProblems ?? 0,
            unsolvedProblems: dataQuality.unsolvedProblems ?? 0,
            attemptedInContest: dataQuality.attemptedInContest ?? 0,
            attemptedInPractice: dataQuality.attemptedInPractice ?? 0,
            modelConfidence: dataQuality.modelConfidence ?? "none",
        },
    };
}

function buildAnalysisEvidence({
    userProfile = {},
    userSubmissions = [],
    tutorSubmissions = [],
    userRatingHistory = [],
    problemsetMetadata = null,
} = {}) {
    const events = normaliseSubmissions(userSubmissions);
    const problemStates = buildProblemStates(events);
    const tutorEvents = normaliseSubmissions(tutorSubmissions);
    const tutorStates = buildProblemStates(tutorEvents);

    const skillModel = buildSkillModel(problemStates, userProfile);
    const topicProfile = buildTopicProfile(problemStates, skillModel, userProfile);
    const ratingProfile = buildRatingProfile(problemStates, skillModel);
    const failureModes = buildFailureModes(events);
    const momentum = buildMomentum(events, problemStates, skillModel);
    const ratingHistory = buildRatingHistoryStats(userRatingHistory, userProfile);
    const languageProfile = buildLanguageProfile(events);
    const tutorComparison = buildTutorComparison({
        userStates: problemStates,
        tutorStates,
        skillModel,
        topicProfile,
        problemsetMetadata,
    });

    const solvedStates = problemStates.filter((state) => state.solved);
    const unsolvedStates = problemStates.filter((state) => !state.solved);
    const attemptedInContest = problemStates.filter((state) => state.attemptedInContest);
    const attemptedInPractice = problemStates.filter((state) => state.attemptedInPractice);
    const dates = events.map((event) => event.createdAt).filter(Boolean);

    const dataQuality = {
        submissions: events.length,
        uniqueProblems: problemStates.length,
        solvedProblems: solvedStates.length,
        unsolvedProblems: unsolvedStates.length,
        attemptedInContest: attemptedInContest.length,
        attemptedInPractice: attemptedInPractice.length,
        practiceRescues: problemStates.filter(
            (state) => state.failedInContestThenSolvedInPractice
        ).length,
        firstActivityAt: dates.length ? Math.min(...dates) : null,
        lastActivityAt: dates.length ? Math.max(...dates) : null,
        modelConfidence: skillModel?.overall?.confidence ?? "none",
        notes: [
            skillModel?.available
                ? "Skill estimates use attempted rated problems only; unobserved problems may bias the estimate."
                : "Not enough rated attempts for a stable skill estimate.",
            "Codeforces rating is used as problem difficulty.",
            "Practice attempts may inflate solve rates compared with contest attempts.",
        ],
    };

    return {
        version: "skill-v1",
        generatedAt: new Date().toISOString(),
        player: {
            handle: userProfile.user ?? null,
            rating: userProfile.rating ?? null,
            maxRating: userProfile.maxRating ?? null,
            rank: userProfile.rank ?? null,
            maxRank: userProfile.maxRank ?? null,
            country: userProfile.country ?? null,
            organization: userProfile.organization ?? null,
        },
        skillModel,
        topicProfile,
        ratingProfile,
        failureModes,
        momentum,
        ratingHistory,
        languageProfile,
        tutorComparison,
        dataQuality,
    };
}

module.exports = {
    normaliseSubmissions,
    buildProblemStates,
    fitAbility,
    buildSkillModel,
    buildTopicProfile,
    buildRatingProfile,
    buildFailureModes,
    buildMomentum,
    buildRatingHistoryStats,
    buildLanguageProfile,
    rankPracticeProblems,
    buildTutorComparison,
    buildAnalyticsSummary,
    buildAnalysisEvidence,
};
