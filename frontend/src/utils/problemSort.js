export const DEFAULT_PROBLEM_SORT = "recommended";

export const PROBLEM_SORT_OPTIONS = [
    { value: "recommended", label: "Recommended", triggerLabel: "Recommended" },
    { value: "newest", label: "Newest first", triggerLabel: "Newest" },
    { value: "oldest", label: "Oldest first", triggerLabel: "Oldest" },
    {
        value: "acceptance-desc",
        label: "Tutor acceptance: high to low",
        triggerLabel: "Acceptance: high → low",
    },
    {
        value: "acceptance-asc",
        label: "Tutor acceptance: low to high",
        triggerLabel: "Acceptance: low → high",
    },
    { value: "random", label: "Random order", triggerLabel: "Random" },
];

function compareIndex(left, right) {
    return String(left?.index ?? "").localeCompare(
        String(right?.index ?? ""),
        undefined,
        { numeric: true, sensitivity: "base" }
    );
}

function contestIdValue(problem) {
    const value = Number(problem?.contestId);
    return Number.isFinite(value) ? value : null;
}

function acceptanceValue(problem) {
    const raw = problem?.acceptanceRate;
    if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
    const parsed = Number.parseFloat(String(raw ?? ""));
    return Number.isFinite(parsed) ? parsed : null;
}

function stableSort(list, compare) {
    return list
        .map((problem, index) => ({ problem, index }))
        .sort((left, right) => {
            const result = compare(left.problem, right.problem);
            return result !== 0 ? result : left.index - right.index;
        })
        .map(({ problem }) => problem);
}

function compareContestRecency(direction) {
    return (left, right) => {
        const leftId = contestIdValue(left);
        const rightId = contestIdValue(right);
        if (leftId == null && rightId == null) return compareIndex(left, right);
        if (leftId == null) return 1;
        if (rightId == null) return -1;
        if (leftId !== rightId) {
            return direction === "newest" ? rightId - leftId : leftId - rightId;
        }
        return compareIndex(left, right);
    };
}

function compareAcceptance(direction) {
    return (left, right) => {
        const leftRate = acceptanceValue(left);
        const rightRate = acceptanceValue(right);
        if (leftRate == null && rightRate == null) return 0;
        if (leftRate == null) return 1;
        if (rightRate == null) return -1;
        return direction === "desc" ? rightRate - leftRate : leftRate - rightRate;
    };
}

function seededRandom(seed) {
    let state = (Number(seed) || 0) >>> 0;
    return () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let value = state;
        value = Math.imul(value ^ (value >>> 15), value | 1);
        value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
        return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    };
}

function shuffleProblems(list, seed) {
    const random = seededRandom(seed);
    const result = [...list];
    for (let index = result.length - 1; index > 0; index--) {
        const swapIndex = Math.floor(random() * (index + 1));
        [result[index], result[swapIndex]] = [result[swapIndex], result[index]];
    }
    return result;
}

/**
 * Return a sorted copy of a problem list. Recency uses Codeforces contest IDs,
 * which increase chronologically; ties fall back to problem index and original
 * order. Random ordering is deterministic for a given seed so re-renders do not
 * reshuffle the list unexpectedly.
 */
export function sortProblems(questions, mode = DEFAULT_PROBLEM_SORT, shuffleSeed = 0) {
    const list = Array.isArray(questions) ? [...questions] : [];
    if (!list.length) return list;

    switch (mode) {
        case "newest":
            return stableSort(list, compareContestRecency("newest"));
        case "oldest":
            return stableSort(list, compareContestRecency("oldest"));
        case "acceptance-desc":
            return stableSort(list, compareAcceptance("desc"));
        case "acceptance-asc":
            return stableSort(list, compareAcceptance("asc"));
        case "random":
            return shuffleProblems(list, shuffleSeed);
        default:
            return list;
    }
}
