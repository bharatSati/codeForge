const test = require("node:test");
const assert = require("node:assert/strict");

const {
    normaliseSubmissions,
    buildProblemStates,
    fitAbility,
    buildAnalysisEvidence,
    buildAnalyticsSummary,
} = require("../services/analysisEngine");
const { ANALYSED_RATINGS, TOPICS } = require("../config/analysis");
const ratedAI = require("../routes/ratedQuestionsAI");
const topicAI = require("../routes/topicWiseAI");

const NOW = Math.floor(Date.now() / 1000);

let nextId = 1;

function submission({
    rating = 1200,
    index = "A",
    contestId = 100,
    verdict = "OK",
    testset = "TESTS",
    passedTestCount = 0,
    participantType = "PRACTICE",
    tags = ["dp"],
    createdAt = NOW - 60,
    name = "Sample Problem",
    language = "GNU C++17",
} = {}) {
    return {
        id: nextId++,
        contestId,
        creationTimeSeconds: createdAt,
        relativeTimeSeconds: 0,
        verdict,
        testset,
        passedTestCount,
        timeConsumedMillis: 100,
        memoryConsumedBytes: 1024,
        programmingLanguage: language,
        author: { participantType },
        problem: {
            contestId,
            index,
            name,
            type: "PROGRAMMING",
            rating,
            tags,
        },
    };
}

test("submission normalisation keeps only rated programming problems", () => {
    const events = normaliseSubmissions([
        submission(),
        submission({ rating: null }),
        submission({ rating: 4000 }),
        {
            ...submission(),
            problem: { ...submission().problem, type: "QUESTION" },
        },
    ]);

    assert.equal(events.length, 1);
    assert.equal(events[0].rating, 1200);
    assert.equal(events[0].isAC, true);
});

test("problem states expose the outcomes consumed by the skill model", () => {
    const events = normaliseSubmissions([
        submission({ index: "A", verdict: "WRONG_ANSWER", testset: "PRETESTS", passedTestCount: 2, createdAt: NOW - 500 }),
        submission({ index: "A", verdict: "WRONG_ANSWER", testset: "TESTS", passedTestCount: 8, createdAt: NOW - 400 }),
        submission({ index: "A", verdict: "OK", passedTestCount: 20, createdAt: NOW - 300 }),
        submission({ index: "B", verdict: "WRONG_ANSWER", testset: "TESTS", passedTestCount: 12, createdAt: NOW - 200 }),
    ]);

    const states = buildProblemStates(events);
    const solved = states.find((state) => state.index === "A");
    const unsolved = states.find((state) => state.index === "B");

    assert.equal(solved.solved, true);
    assert.equal(solved.outcome, 1);
    assert.equal(solved.attemptsToAC, 3);
    assert.equal(solved.firstTryAC, false);
    assert.equal(solved.firstTryOutcome, 0);

    assert.equal(unsolved.solved, false);
    assert.equal(unsolved.outcome, 0);
    assert.equal(unsolved.nearMiss, true);
    assert.equal(unsolved.systemTestFailures, 1);
});

test("1PL fit recovers the boundary between reliable solves and failures", () => {
    const states = [
        ...Array.from({ length: 30 }, () => ({
            rating: 1000,
            outcome: 1,
            uniformWeight: 1,
            recencyWeight: 1,
        })),
        ...Array.from({ length: 30 }, () => ({
            rating: 2000,
            outcome: 0,
            uniformWeight: 1,
            recencyWeight: 1,
        })),
    ];

    const fit = fitAbility(states, {
        priorTheta: 1500,
        priorSd: 1000,
        minN: 8,
        weightKey: "uniformWeight",
    });

    assert.ok(fit);
    assert.ok(fit.ability >= 1400 && fit.ability <= 1600, `ability=${fit.ability}`);
    assert.equal(fit.n, 60);
    assert.equal(fit.solved, 30);
});

test("lapse term stops rare easy failures from collapsing a strong profile", () => {
    const states = [
        ...Array.from({ length: 300 }, () => ({
            rating: 1000,
            outcome: 1,
            uniformWeight: 1,
            recencyWeight: 1,
        })),
        ...Array.from({ length: 3 }, () => ({
            rating: 800,
            outcome: 0,
            uniformWeight: 1,
            recencyWeight: 1,
        })),
    ];

    const fit = fitAbility(states, {
        priorTheta: 4000,
        priorSd: 300,
        fixedScale: 125,
        minN: 8,
        weightKey: "uniformWeight",
    });

    assert.ok(fit);
    // Without the lapse floor, the three easy failures saturate the likelihood
    // and drag ability towards the failure rating.
    assert.ok(fit.ability >= 3500, `ability=${fit.ability}`);
});

test("analysis evidence covers every rating and topic with real counts", () => {
    const userSubmissions = [];

    // A solved ladder: easy problems are solved, hard problems are not.
    for (let index = 0; index < 12; index += 1) {
        userSubmissions.push(submission({
            contestId: 200,
            index: `A${index}`,
            rating: 1200,
            verdict: "OK",
            passedTestCount: 30,
            createdAt: NOW - 1000 + index,
        }));
    }
    for (let index = 0; index < 8; index += 1) {
        userSubmissions.push(submission({
            contestId: 201,
            index: `B${index}`,
            rating: 2400,
            verdict: "WRONG_ANSWER",
            testset: "TESTS",
            passedTestCount: 5,
            createdAt: NOW - 800 + index,
        }));
    }

    const tutorSubmissions = [
        submission({ contestId: 300, index: "C", rating: 1500, verdict: "OK" }),
        submission({ contestId: 301, index: "D", rating: 1500, verdict: "OK" }),
    ];

    const evidence = buildAnalysisEvidence({
        userProfile: { user: "alice", rating: 1300, maxRating: 1400 },
        userSubmissions,
        tutorSubmissions,
        userRatingHistory: [
            {
                contestId: 1,
                contestName: "Round 1",
                rank: 100,
                oldRating: 1200,
                newRating: 1250,
                ratingUpdateTimeSeconds: NOW - 40 * 24 * 60 * 60,
            },
            {
                contestId: 2,
                contestName: "Round 2",
                rank: 80,
                oldRating: 1250,
                newRating: 1300,
                ratingUpdateTimeSeconds: NOW - 5 * 24 * 60 * 60,
            },
        ],
    });

    assert.equal(evidence.version, "skill-v1");
    assert.equal(evidence.ratingProfile.length, ANALYSED_RATINGS.length);
    assert.equal(evidence.topicProfile.length, TOPICS.length);
    assert.equal(evidence.skillModel.available, true);

    const band1200 = evidence.ratingProfile.find((row) => row.rating === 1200);
    const band2400 = evidence.ratingProfile.find((row) => row.rating === 2400);
    assert.equal(band1200.attempted, 12);
    assert.equal(band1200.solved, 12);
    assert.equal(band2400.attempted, 8);
    assert.equal(band2400.solved, 0);
    assert.equal(band2400.nearMissCount, 8);
    assert.equal(band2400.dominantFailureVerdict, "WRONG_ANSWER");
    assert.equal(band2400.failureSubmissions, 8);

    const dp = evidence.topicProfile.find((row) => row.topic === "dp");
    assert.equal(dp.attempted, 20);
    assert.equal(dp.solved, 12);
    assert.equal(dp.dominantFailureVerdict, "WRONG_ANSWER");

    const zones = evidence.skillModel.zones;
    assert.ok(zones.comfortMaxRating <= zones.stretchMinRating);
    assert.ok(zones.stretchMinRating < zones.stretchMaxRating);
    assert.ok(zones.stretchMaxRating < zones.dangerFromRating);

    assert.equal(evidence.tutorComparison.recommendedProblems.length, 2);
    assert.equal(evidence.ratingHistory.contests, 2);
    assert.equal(evidence.ratingHistory.deltaLast30Days, 50);
});

test("analytics summary exposes the UI contract without raw submissions", () => {
    const userSubmissions = [
        ...Array.from({ length: 7 }, (_, index) => submission({
            contestId: 700 + index,
            index: "A",
            rating: 1200,
            verdict: "OK",
            tags: ["dp"],
            createdAt: NOW - 600 + index,
        })),
        submission({
            contestId: 720,
            index: "B",
            rating: 1600,
            verdict: "WRONG_ANSWER",
            testset: "TESTS",
            passedTestCount: 4,
            tags: ["graphs"],
            createdAt: NOW - 500,
        }),
    ];
    const tutorSubmissions = [
        submission({ contestId: 800, index: "C", rating: 1300, verdict: "OK", tags: ["dp"] }),
        submission({ contestId: 801, index: "D", rating: 1400, verdict: "OK", tags: ["graphs"] }),
    ];

    const evidence = buildAnalysisEvidence({
        userProfile: { user: "alice", rating: 1300, maxRating: 1400 },
        userSubmissions,
        tutorSubmissions,
        userRatingHistory: [
            {
                contestId: 1,
                contestName: "Round 1",
                rank: 100,
                oldRating: 1250,
                newRating: 1300,
                ratingUpdateTimeSeconds: NOW - 5 * 24 * 60 * 60,
            },
        ],
    });
    const analytics = buildAnalyticsSummary(evidence);

    assert.equal(analytics.version, "skill-v1");
    assert.equal(analytics.player.handle, "alice");
    assert.equal(analytics.skill.available, true);
    assert.equal(analytics.skill.ability, evidence.skillModel.overall.ability);
    assert.equal(analytics.skill.solveCurve.length, ANALYSED_RATINGS.length);
    assert.equal(analytics.skill.solveCurve[0].rating, 800);
    assert.equal(analytics.skill.solveCurve.at(-1).rating, 3500);
    assert.equal(analytics.topicSignals.weakest[0].topic, "dp");
    assert.equal(analytics.recommendedProblems.length, 2);
    assert.ok("predictedSolveProbability" in analytics.recommendedProblems[0]);
    assert.ok(analytics.recommendedProblems[0].key);
    assert.ok(analytics.failureModes.byVerdict.every((entry) => entry.verdict !== "OK"));
    assert.equal(analytics.failureModes.byVerdict[0].verdict, "WRONG_ANSWER");
    assert.equal(analytics.tutor.coverage, 0);
    assert.equal(analytics.ratingHistory.contests, 1);
    assert.equal(analytics.language.primaryLanguage, "GNU C++17");
    assert.equal(analytics.dataQuality.submissions, 8);
    assert.equal(JSON.stringify(analytics).includes("userSubmissions"), false);
});

test("analytics summary keeps skill-unavailable histories explicit", () => {
    const evidence = buildAnalysisEvidence({
        userProfile: { user: "newbie", rating: 800, maxRating: 800 },
        userSubmissions: [],
        tutorSubmissions: [],
        userRatingHistory: [],
    });
    const analytics = buildAnalyticsSummary(evidence);

    assert.equal(analytics.skill.available, false);
    assert.equal(analytics.skill.ability, null);
    assert.deepEqual(analytics.skill.solveCurve, []);
    assert.deepEqual(analytics.topicSignals.weakest, []);
    assert.deepEqual(analytics.recommendedProblems, []);
    assert.equal(analytics.dataQuality.modelConfidence, "none");
});

test("empty histories produce an explicit unavailable model, not invented facts", () => {
    const evidence = buildAnalysisEvidence({
        userProfile: { user: "newbie", rating: 800, maxRating: 800 },
        userSubmissions: [],
        tutorSubmissions: [],
        userRatingHistory: [],
    });

    assert.equal(evidence.skillModel.available, false);
    assert.equal(evidence.skillModel.reason, "Not enough rated problem attempts to fit a skill model.");
    assert.equal(evidence.ratingProfile.length, ANALYSED_RATINGS.length);
    assert.ok(evidence.ratingProfile.every((row) => row.attempted === 0));
    assert.ok(evidence.topicProfile.every((row) => row.attempted === 0 && row.ability === null));
    assert.equal(evidence.dataQuality.modelConfidence, "none");
});

test("prompts switch to the evidence pack when it is supplied", () => {
    const evidence = buildAnalysisEvidence({
        userProfile: { user: "alice", rating: 1300, maxRating: 1400 },
        userSubmissions: [
            submission({ contestId: 400, index: "E", rating: 1300, verdict: "OK" }),
        ],
    });

    const ratedPrompt = ratedAI.buildPrompt({ evidence });
    const topicPrompt = topicAI.buildPrompt({ evidence });

    assert.match(ratedPrompt, /RATING TABLE/);
    assert.match(ratedPrompt, /EVIDENCE \(JSON\)/);
    assert.match(ratedPrompt, /EXACTLY 28 objects/);
    assert.match(ratedPrompt, /CLARITY RULES/);
    assert.match(ratedPrompt, /exactly three paragraphs/);
    assert.match(ratedPrompt, /"overall":"[^"]*\\n\\n/);
    assert.match(ratedPrompt, /"patterns":\[/);
    assert.match(ratedPrompt, /WHAT THE PATTERN SAYS/);
    assert.match(topicPrompt, /TOPIC TABLE/);
    assert.match(topicPrompt, /EVIDENCE \(JSON\)/);
    assert.match(topicPrompt, /EXACTLY 20 objects/);
    assert.match(topicPrompt, /CLARITY RULES/);
    assert.match(topicPrompt, /exactly three paragraphs/);
    assert.match(topicPrompt, /"overall":"[^"]*\\n\\n/);
    assert.match(topicPrompt, /"patterns":\[/);
    assert.match(topicPrompt, /WHAT THE PATTERN SAYS/);
});

test("normalisers reject a systematically too-brief analysis", () => {
    const userSubmissions = Array.from({ length: 8 }, (_, index) => submission({
        contestId: 600 + index,
        index: "A",
        rating: 1200 + index * 100,
        verdict: "OK",
    }));

    const evidence = buildAnalysisEvidence({
        userProfile: { user: "alice", rating: 1500, maxRating: 1600 },
        userSubmissions,
    });

    assert.throws(
        () => ratedAI.normaliseRatingAnalysis({
            overall: "alice, test.",
            patterns: [
                "Your eventual solve level is much higher than your first-try level across bands.",
                "Your contest level trails your practice level by a wide margin.",
            ],
            items: [1200, 1300, 1400, 1500].map((rating) => ({ rating, analysis: "Too short." })),
        }, evidence),
        /too brief/
    );
});

test("normalisers do not label an omitted band or topic as absent evidence", () => {
    const evidence = buildAnalysisEvidence({
        userProfile: { user: "alice", rating: 1300, maxRating: 1400 },
        userSubmissions: [
            submission({ contestId: 500, index: "F", rating: 1300, verdict: "OK", tags: ["dp"] }),
        ],
    });

    const [, ratingItems] = ratedAI.normaliseRatingAnalysis(
        {
            overall: "alice, test.",
            patterns: [
                "Your eventual solve level is much higher than your first-try level across bands.",
                "Your contest level trails your practice level by a wide margin.",
            ],
            items: [{ rating: 1200, analysis: "Present." }],
        },
        evidence
    );
    assert.match(
        ratingItems.find((item) => item.rating === 1300).analysis,
        /omitted this rating band/
    );
    assert.match(
        ratingItems.find((item) => item.rating === 1400).analysis,
        /No rated attempts/
    );

    const [, topicItems] = topicAI.normaliseTopicAnalysis(
        {
            overall: "alice, test.",
            patterns: [
                "Your eventual solve level is much higher than your first-try level across bands.",
                "Your contest level trails your practice level by a wide margin.",
            ],
            items: [{ topic: "math", analysis: "Present." }],
        },
        evidence
    );
    assert.match(
        topicItems.find((item) => item.topic === "dp").analysis,
        /omitted this topic/
    );
    assert.match(
        topicItems.find((item) => item.topic === "implementation").analysis,
        /No rated attempts/
    );
});
