// Shared analysis vocabulary.
// These lists are index-aligned with the data returned by the API routes and
// with the analysis arrays consumed by the frontend.

const VERDICTS = [
    "MEMORY_LIMIT_EXCEEDED",
    "WRONG_ANSWER",
    "TIME_LIMIT_EXCEEDED",
    "COMPILATION_ERROR",
    "RUNTIME_ERROR",
];

const TOPICS = [
    "implementation",
    "math",
    "brute force",
    "sortings",
    "binary search",
    "two pointers",
    "strings",
    "bit manipulation",
    "greedy",
    "data structures",
    "number theory",
    "combinatorics",
    "graphs",
    "trees",
    "dp",
    "constructive algorithms",
    "game theory",
    "probabilities",
    "geometry",
    "interactive",
];

const MIN_ANALYSED_RATING = 800;
const MAX_ANALYSED_RATING = 3500;
const RATING_STEP = 100;

// Ratings the AI must cover, ascending. The frontend indexes the rating
// analysis by (rating - 800) / 100, so this order is part of the contract.
const ANALYSED_RATINGS = [];
for (let rating = MIN_ANALYSED_RATING; rating <= MAX_ANALYSED_RATING; rating += RATING_STEP) {
    ANALYSED_RATINGS.push(rating);
}

module.exports = {
    VERDICTS,
    TOPICS,
    MIN_ANALYSED_RATING,
    MAX_ANALYSED_RATING,
    RATING_STEP,
    ANALYSED_RATINGS,
};
