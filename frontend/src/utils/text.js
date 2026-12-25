const TOPIC_LABELS = {
    dp: "DP",
    "2-sat": "2-SAT",
    "meet-in-the-middle": "Meet in the middle",
    "divide and conquer": "Divide and conquer",
    "dfs and similar": "DFS and similar",
    "shortest paths": "Shortest paths",
    "ternary search": "Ternary search",
    "string suffix structures": "String suffix structures",
    flows: "Flows",
};

export function titleCase(value) {
    if (!value) return "";
    return String(value).replace(/\b\w/g, (character) => character.toUpperCase());
}

export function formatTopic(value) {
    if (!value) return "";
    const key = String(value).toLowerCase();
    return TOPIC_LABELS[key] || titleCase(value);
}

const DEFAULT_PROVIDER_MODELS = {
    groq: "openai/gpt-oss-120b",
    gemini: "gemini-3.8-flash",
};

export function formatModel(model, provider) {
    if (model) {
        const label = String(model).trim().replace(/^models\//, "").trim();
        if (label) return label;
    }
    const providerKey = String(provider || "").trim().toLowerCase();
    return DEFAULT_PROVIDER_MODELS[providerKey] || null;
}

/**
 * Split LLM output into readable paragraphs while preserving single line
 * breaks inside a paragraph. Empty lines become paragraph boundaries.
 */
export function splitParagraphs(text) {
    if (!text) return [];
    return String(text)
        .replace(/\r\n/g, "\n")
        .split(/\n{2,}/)
        .map((paragraph) => paragraph.trim())
        .filter(Boolean);
}
