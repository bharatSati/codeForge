import "../componentsCSS/analyticsPanel.css";
import { formatTopic, titleCase } from "../utils/text.js";

const VERDICT_LABELS = {
    WRONG_ANSWER: "Wrong answer",
    TIME_LIMIT_EXCEEDED: "Time limit",
    MEMORY_LIMIT_EXCEEDED: "Memory limit",
    RUNTIME_ERROR: "Runtime error",
    COMPILATION_ERROR: "Compile error",
    PRESENTATION_ERROR: "Presentation error",
    IDLENESS_LIMIT_EXCEEDED: "Idleness limit",
    SECURITY_VIOLATED: "Security violation",
    CRASHED: "Crashed",
    CHALLENGED: "Challenged",
    PARTIAL: "Partial",
    FAILED: "Failed",
};

const CONFIDENCE_LABELS = {
    high: "High confidence",
    medium: "Medium confidence",
    low: "Low confidence",
    none: "Not enough data",
};

const MIN_RATING = 800;
const MAX_RATING = 3500;
const ANALYSIS_METHODOLOGY_URL = "https://github.com/bharatSati/codeForge/blob/master/README.md#5-how-the-analysis-works";

function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
}

function toNumber(value) {
    if (value == null || value === "") return null;
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
}

function formatNumber(value, digits = 0) {
    const number = toNumber(value);
    if (number == null) return "—";
    return number.toLocaleString("en-US", {
        maximumFractionDigits: digits,
        minimumFractionDigits: 0,
    });
}

function formatSigned(value, digits = 0) {
    const number = toNumber(value);
    if (number == null) return "—";
    const formatted = formatNumber(Math.abs(number), digits);
    if (number === 0) return "0";
    return `${number > 0 ? "+" : "−"}${formatted}`;
}

function formatPercent(value) {
    const number = toNumber(value);
    if (number == null) return "—";
    return `${Math.round(number * 100)}%`;
}

function clampRating(value) {
    const number = toNumber(value);
    if (number == null) return null;
    return clamp(number, MIN_RATING, MAX_RATING);
}

function curveProbabilityAt(curve, rating) {
    if (!curve.length) return null;
    const first = curve[0];
    const last = curve[curve.length - 1];
    if (rating <= first.rating) return first.probability;
    if (rating >= last.rating) return last.probability;

    for (let index = 1; index < curve.length; index += 1) {
        const previous = curve[index - 1];
        const next = curve[index];
        if (rating <= next.rating) {
            const span = next.rating - previous.rating;
            if (!span) return next.probability;
            const progress = (rating - previous.rating) / span;
            return previous.probability + progress * (next.probability - previous.probability);
        }
    }
    return last.probability;
}

function SolveCurve({ curve, zones, currentRating }) {
    if (!curve.length) return null;

    const width = 380;
    const height = 236;
    const pad = { top: 26, right: 20, bottom: 32, left: 44 };
    const innerWidth = width - pad.left - pad.right;
    const innerHeight = height - pad.top - pad.bottom;

    const x = (rating) => (
        pad.left +
        ((clamp(rating, MIN_RATING, MAX_RATING) - MIN_RATING) / (MAX_RATING - MIN_RATING)) * innerWidth
    );
    const y = (probability) => (
        pad.top + (1 - clamp(probability, 0, 1)) * innerHeight
    );

    const linePoints = curve
        .map((point) => `${x(point.rating).toFixed(1)} ${y(point.probability).toFixed(1)}`)
        .join(" L ");
    const areaPath = `M ${x(curve[0].rating).toFixed(1)} ${y(0).toFixed(1)} L ${linePoints} L ${x(curve[curve.length - 1].rating).toFixed(1)} ${y(0).toFixed(1)} Z`;

    const comfortMax = clampRating(zones.comfortMaxRating);
    const stretchMin = clampRating(zones.stretchMinRating);
    const stretchMax = clampRating(zones.stretchMaxRating);
    const dangerFrom = clampRating(zones.dangerFromRating);

    // Fill the plot with contiguous, subtle zone washes. The backend zones can
    // have a gap between comfort/stretch and stretch/danger thresholds; using
    // the midpoint keeps the chart clean while the legend states exact limits.
    const comfortEnd = comfortMax != null
        ? (stretchMin != null && stretchMin > comfortMax ? (comfortMax + stretchMin) / 2 : comfortMax)
        : null;
    const stretchEnd = stretchMax != null
        ? (dangerFrom != null && dangerFrom > stretchMax ? (stretchMax + dangerFrom) / 2 : stretchMax)
        : null;

    const zoneBands = [];
    if (comfortEnd != null) {
        zoneBands.push({
            key: "comfort",
            from: MIN_RATING,
            to: comfortEnd,
            className: "analyticsSvgZoneComfort",
        });
    }
    const stretchStart = comfortEnd ?? stretchMin;
    if (stretchEnd != null && stretchStart != null && stretchEnd > stretchStart) {
        zoneBands.push({
            key: "stretch",
            from: stretchStart,
            to: stretchEnd,
            className: "analyticsSvgZoneStretch",
        });
    }
    const dangerStart = stretchEnd ?? dangerFrom;
    if (dangerStart != null && dangerStart < MAX_RATING) {
        zoneBands.push({
            key: "danger",
            from: dangerStart,
            to: MAX_RATING,
            className: "analyticsSvgZoneDanger",
        });
    }

    const zoneBoundaries = [...new Set(
        zoneBands
            .flatMap((band) => [band.from, band.to])
            .filter((rating) => rating > MIN_RATING && rating < MAX_RATING)
    )];

    const probabilityTicks = [0, 0.25, 0.5, 0.75, 1];
    const ratingTicks = [800, 1200, 1600, 2000, 2400, 2800, 3500];
    const markerRating = clampRating(currentRating);
    const markerProbability = markerRating != null
        ? curveProbabilityAt(curve, markerRating)
        : null;
    const markerLabel = markerRating != null
        ? `Current ${formatNumber(currentRating)}${markerProbability != null ? ` · ${Math.round(markerProbability * 100)}%` : ""}`
        : null;
    const markerLabelWidth = markerLabel
        ? Math.max(88, markerLabel.length * 6.1 + 22)
        : 0;
    const markerLabelCenterX = markerRating != null
        ? clamp(
            x(markerRating),
            pad.left + markerLabelWidth / 2,
            width - pad.right - markerLabelWidth / 2
        )
        : null;
    const markerLabelY = markerProbability != null && markerProbability >= 0.65
        ? pad.top + innerHeight - 30
        : pad.top + 7;

    const summary = [
        ...curve
            .filter((point) => [1000, 1500, 2000, 2500, 3000].includes(point.rating))
            .map((point) => `${point.rating}: ${Math.round(point.probability * 100)}%`),
        ...(markerRating != null && markerProbability != null
            ? [`current ${formatNumber(currentRating)}: ${Math.round(markerProbability * 100)}%`]
            : []),
    ].join(", ");

    return (
        <svg
            className="analyticsCurve"
            viewBox={`0 0 ${width} ${height}`}
            role="img"
            aria-label={`Predicted solve probability by problem rating. ${summary}.`}
        >
            <title>Predicted solve probability by problem rating</title>
            <defs>
                <linearGradient id="analyticsCurveFill" x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0%" stopColor="rgba(var(--red-rgb), 0.14)" />
                    <stop offset="100%" stopColor="rgba(var(--red-rgb), 0)" />
                </linearGradient>
            </defs>

            {zoneBands.map((band) => {
                const fromX = x(band.from);
                const bandWidth = x(band.to) - fromX;
                if (bandWidth <= 0) return null;
                return (
                    <rect
                        key={band.key}
                        className={band.className}
                        x={fromX}
                        y={pad.top}
                        width={bandWidth}
                        height={innerHeight}
                    />
                );
            })}

            {probabilityTicks.map((tick) => (
                <g key={tick}>
                    <line
                        className={tick === 0 ? "analyticsCurveBaseline" : "analyticsCurveGrid"}
                        x1={pad.left}
                        x2={width - pad.right}
                        y1={y(tick)}
                        y2={y(tick)}
                    />
                    <text
                        className="analyticsCurveAxisLabel"
                        x={pad.left - 9}
                        y={y(tick) + 3.5}
                        textAnchor="end"
                    >
                        {Math.round(tick * 100)}%
                    </text>
                </g>
            ))}

            {ratingTicks.map((tick) => (
                <g key={tick}>
                    {tick !== MIN_RATING && tick !== MAX_RATING ? (
                        <line
                            className="analyticsCurveGridVertical"
                            x1={x(tick)}
                            x2={x(tick)}
                            y1={pad.top}
                            y2={pad.top + innerHeight}
                        />
                    ) : null}
                    <text
                        className="analyticsCurveAxisLabel"
                        x={x(tick)}
                        y={height - 8}
                        textAnchor="middle"
                    >
                        {tick}
                    </text>
                </g>
            ))}

            {zoneBoundaries.map((rating) => (
                <line
                    key={rating}
                    className="analyticsCurveZoneLine"
                    x1={x(rating)}
                    x2={x(rating)}
                    y1={pad.top}
                    y2={pad.top + innerHeight}
                />
            ))}

            <path className="analyticsCurveArea" d={areaPath} />
            <path
                className="analyticsCurveLine"
                d={`M ${linePoints}`}
                pathLength="1"
            />

            {markerRating != null ? (
                <g className="analyticsCurveMarkerGroup">
                    <line
                        className="analyticsCurveMarker"
                        x1={x(markerRating)}
                        x2={x(markerRating)}
                        y1={pad.top}
                        y2={pad.top + innerHeight}
                    />
                    {markerProbability != null ? (
                        <>
                            <circle
                                className="analyticsCurvePointHalo"
                                cx={x(markerRating)}
                                cy={y(markerProbability)}
                                r="8"
                            />
                            <circle
                                className="analyticsCurvePoint"
                                cx={x(markerRating)}
                                cy={y(markerProbability)}
                                r="4"
                            />
                        </>
                    ) : null}
                    {markerLabel ? (
                        <>
                            <rect
                                className="analyticsCurveMarkerPill"
                                x={markerLabelCenterX - markerLabelWidth / 2}
                                y={markerLabelY}
                                width={markerLabelWidth}
                                height="23"
                                rx="5"
                            />
                            <text
                                className="analyticsCurveMarkerLabel"
                                x={markerLabelCenterX}
                                y={markerLabelY + 15.5}
                                textAnchor="middle"
                            >
                                {markerLabel}
                            </text>
                        </>
                    ) : null}
                </g>
            ) : null}
        </svg>
    );
}

function contestPracticeHint(skill) {
    const contest = toNumber(skill.contestAbility);
    const practice = toNumber(skill.practiceAbility);
    if (contest != null && practice != null) {
        return `Contest ${formatNumber(contest)} · practice ${formatNumber(practice)}`;
    }
    if (contest != null) return `Practice data too small · contest ${formatNumber(contest)}`;
    if (practice != null) return `Contest data too small · practice ${formatNumber(practice)}`;
    return "Not enough data to compare yet";
}

function buildMetrics({ skill, player, dataQuality, tutor }) {
    if (skill.available) {
        return [
            {
                key: "ability",
                label: "Estimated level",
                value: formatNumber(skill.ability),
                hint: `± ${formatNumber(skill.standardError)} uncertainty · ${formatSigned(skill.gapToCurrentRating)} vs current rating`,
                primary: true,
            },
            {
                key: "rating",
                label: "Current rating",
                value: formatNumber(skill.currentRating ?? player.rating),
                hint: `Peak ${formatNumber(player.maxRating ?? skill.maxRating)}`,
            },
            {
                key: "form",
                label: "Recent form",
                value: formatSigned(skill.formDelta),
                hint: "Compared with career average",
            },
            {
                key: "context",
                label: "Contest gap",
                value: formatSigned(skill.contestVsPracticeDelta),
                hint: contestPracticeHint(skill),
            },
            {
                key: "first-try",
                label: "First-try level",
                value: formatNumber(skill.firstTryAbility),
                hint: "Estimated level before retries",
            },
        ];
    }

    return [
        {
            key: "submissions",
            label: "Submissions",
            value: formatNumber(dataQuality.submissions),
            hint: `${formatNumber(dataQuality.uniqueProblems)} unique problems`,
            primary: true,
        },
        {
            key: "solved",
            label: "Solved",
            value: formatNumber(dataQuality.solvedProblems),
            hint: `${formatNumber(dataQuality.unsolvedProblems)} attempted without AC`,
        },
        {
            key: "contest",
            label: "Contest",
            value: formatNumber(dataQuality.attemptedInContest),
            hint: "Problems tried in contests",
        },
        {
            key: "practice",
            label: "Practice",
            value: formatNumber(dataQuality.attemptedInPractice),
            hint: "Problems tried in practice",
        },
        {
            key: "coverage",
            label: "Tutor coverage",
            value: formatPercent(tutor.coverage),
            hint: (toNumber(tutor.tutorSolvedProblems) ?? 0) > 0
                ? `${formatNumber(tutor.commonSolvedProblems)} of ${formatNumber(tutor.tutorSolvedProblems)} tutor problems also solved`
                : "No tutor problems to compare with",
        },
    ];
}

function AnalyticsLoading() {
    return (
        <section
            className="analyticsPanel analyticsPanelLoading"
            aria-labelledby="analytics-heading"
            aria-busy="true"
        >
            <header className="analyticsHeader">
                <h2 id="analytics-heading" className="analyticsHeading">Performance profile</h2>
                <p className="analyticsMeta analyticsLoadingStatus" role="status">
                    <span className="analyticsLoadingDot" aria-hidden="true" />
                    Generating analytics from your Codeforces history…
                </p>
            </header>

            <div className="analyticsIndeterminate" aria-hidden="true">
                <span />
            </div>

            <div className="analyticsStats" aria-hidden="true">
                {[0, 1, 2, 3, 4].map((index) => (
                    <div key={index} className="analyticsStat">
                        <span className="analyticsSkeletonLine analyticsSkeletonLabel" />
                        <span className="analyticsSkeletonLine analyticsSkeletonValue" />
                        <span className="analyticsSkeletonLine analyticsSkeletonHint" />
                    </div>
                ))}
            </div>

            <div className="analyticsBody" aria-hidden="true">
                <section className="analyticsSection analyticsCurveSection">
                    <span className="analyticsSkeletonLine analyticsSkeletonHeading" />
                    <span className="analyticsSkeletonLine analyticsSkeletonCurve" />
                    <span className="analyticsSkeletonLine analyticsSkeletonBar" />
                    <span className="analyticsSkeletonLine analyticsSkeletonBand" />
                    <span className="analyticsSkeletonLine analyticsSkeletonBand" />
                </section>
                <section className="analyticsSection">
                    <span className="analyticsSkeletonLine analyticsSkeletonHeading" />
                    <span className="analyticsSkeletonLine analyticsSkeletonRow" />
                    <span className="analyticsSkeletonLine analyticsSkeletonRow" />
                    <span className="analyticsSkeletonLine analyticsSkeletonRow" />
                    <span className="analyticsSkeletonLine analyticsSkeletonRow analyticsSkeletonRowShort" />
                </section>
                <section className="analyticsSection">
                    <span className="analyticsSkeletonLine analyticsSkeletonHeading" />
                    <span className="analyticsSkeletonLine analyticsSkeletonRow" />
                    <span className="analyticsSkeletonLine analyticsSkeletonRow" />
                    <span className="analyticsSkeletonLine analyticsSkeletonRow analyticsSkeletonRowShort" />
                </section>
            </div>
        </section>
    );
}

function AnalyticsError({ error, onRetry }) {
    return (
        <section className="analyticsPanel analyticsPanelError" aria-labelledby="analytics-heading">
            <header className="analyticsHeader">
                <h2 id="analytics-heading" className="analyticsHeading">Performance profile</h2>
                <p className="analyticsMeta">Analytics unavailable</p>
            </header>
            <div className="analyticsError" role="alert">
                <div className="analyticsErrorCopy">
                    <p className="analyticsErrorTitle">Could not generate analytics</p>
                    <p className="analyticsErrorMessage">
                        {error || "AI analysis is temporarily unavailable. Please try again in a moment."}
                    </p>
                </div>
                {onRetry ? (
                    <button type="button" className="analyticsRetry" onClick={onRetry}>
                        Try again
                    </button>
                ) : null}
            </div>
        </section>
    );
}

export default function AnalyticsPanel({
    analytics,
    status = "ready",
    error,
    onRetry,
}) {
    // Analytics are computed from Codeforces history and arrive with the base
    // sheet. Only fall back to loading/error UI when there is no data to show.
    if (!analytics) {
        if (status === "loading") return <AnalyticsLoading />;
        if (status === "error") return <AnalyticsError error={error} onRetry={onRetry} />;
        return null;
    }

    const skill = analytics.skill || {};
    const zones = skill.zones || {};
    const momentum = analytics.momentum || {};
    const failures = analytics.failureModes || {};
    const topicSignals = analytics.topicSignals || {};
    const tutor = analytics.tutor || {};
    const history = analytics.ratingHistory || {};
    const language = analytics.language || {};
    const dataQuality = analytics.dataQuality || {};
    const player = analytics.player || {};
    const recommendations = analytics.recommendedProblems || [];
    const ratingBands = analytics.ratingBands || {};
    const weakestTopics = topicSignals.weakest || [];
    const strongestTopics = topicSignals.strongest || [];
    const failureVerdicts = failures.byVerdict || [];
    const maxFailureCount = Math.max(1, ...failureVerdicts.map((entry) => entry.count || 0));
    const hasSkill = Boolean(skill.available);
    const currentRating = skill.currentRating ?? player.rating ?? null;
    const metrics = buildMetrics({ skill, player, dataQuality, tutor });
    const coverageWidth = clamp(Math.round((toNumber(tutor.coverage) ?? 0) * 100), 0, 100);
    const confidence = skill.confidence || "none";

    const gapItems = [
        ...(tutor.topicGaps || []).slice(0, 2).map((gap) => `${formatTopic(gap.topic)} +${gap.missing}`),
        ...(tutor.ratingGaps || []).slice(0, 2).map((gap) => `${formatNumber(gap.rating)} +${gap.missing}`),
    ];

    const bandRows = [];
    if (ratingBands.strongest) {
        bandRows.push({
            key: "strongest",
            label: "Strongest",
            band: ratingBands.strongest,
        });
    }
    if (
        ratingBands.weakest
        && (!ratingBands.strongest || ratingBands.weakest.rating !== ratingBands.strongest.rating)
    ) {
        bandRows.push({
            key: "weakest",
            label: "Weakest",
            band: ratingBands.weakest,
        });
    }

    const momentumStats = [
        {
            key: "submissions30",
            label: "Submissions · 30d",
            raw: toNumber(momentum.submissionsLast30Days),
            format: (value) => formatNumber(value),
            title: "Rated submissions in the last 30 days",
        },
        {
            key: "solved90",
            label: "Solved · 90d",
            raw: toNumber(momentum.solvedProblemsLast90Days),
            format: (value) => formatNumber(value),
            title: "Problems solved in the last 90 days",
        },
        {
            key: "streak",
            label: "Streak",
            raw: toNumber(momentum.currentStreakDays),
            format: (value) => `${formatNumber(value)}d`,
            title: "Current daily activity streak",
        },
        {
            key: "activeDays",
            label: "Active days · 90d",
            raw: toNumber(momentum.activeDaysLast90Days),
            format: (value) => formatNumber(value),
            title: "Days with at least one submission in the last 90 days",
        },
        {
            key: "pace",
            label: "Pace per week",
            raw: toNumber(momentum.submissionsPerWeekLast90Days),
            format: (value) => `${formatNumber(value, 1)}/wk`,
            title: "Average submissions per week over the last 90 days",
        },
        {
            key: "longestBreak",
            label: "Longest break",
            raw: toNumber(momentum.longestGapDays),
            format: (value) => `${formatNumber(value)}d`,
            title: "Longest gap between active days",
        },
    ]
        .filter((stat) => stat.raw != null)
        .map((stat) => ({
            ...stat,
            value: stat.format(stat.raw),
        }));
    const hasRecentActivity = momentumStats.some((stat) => stat.raw > 0);

    const daysActive = toNumber(momentum.daysSinceLastActivity);
    const lastActiveLabel = !hasRecentActivity || daysActive == null
        ? "no recent activity"
        : daysActive < 1
            ? "active today"
            : `last active ${formatNumber(daysActive, 1)}d ago`;
    const hasFailures = (toNumber(failures.failedSubmissions) ?? 0) > 0;
    const hasTutorData = (toNumber(tutor.tutorSolvedProblems) ?? 0) > 0;
    const metaParts = [
        `Based on ${formatNumber(dataQuality.submissions)} rated submissions`,
        `${formatNumber(dataQuality.uniqueProblems)} problems`,
        CONFIDENCE_LABELS[confidence] || titleCase(confidence),
    ];
    if (language.primaryLanguage) metaParts.push(`Mostly ${language.primaryLanguage}`);

    return (
        <section className="analyticsPanel" aria-labelledby="analytics-heading">
            <header className="analyticsHeader">
                <h2 id="analytics-heading" className="analyticsHeading">Performance profile</h2>
                <p className="analyticsMeta">{metaParts.join(" · ")}</p>
            </header>

            <div className="analyticsStats">
                {metrics.map((metric) => (
                    <div
                        key={metric.key}
                        className={`analyticsStat${metric.primary ? " analyticsStatPrimary" : ""}`}
                        title={metric.hint}
                    >
                        <span className="analyticsStatLabel">{metric.label}</span>
                        <strong className="analyticsStatValue">{metric.value}</strong>
                        <span className="analyticsStatHint">{metric.hint}</span>
                    </div>
                ))}
            </div>

            <div className="analyticsBody">
                <section className="analyticsSection analyticsCurveSection" aria-label="Solve probability">
                    <div className="analyticsSectionHead">
                        <h3 className="analyticsLabel">Solve probability</h3>
                        <span className="analyticsSectionMeta">Chance to solve by rating</span>
                    </div>

                    {hasSkill && skill.solveCurve?.length ? (
                        <>
                            <SolveCurve
                                curve={skill.solveCurve}
                                zones={zones}
                                currentRating={currentRating}
                            />
                            <div className="analyticsZones" aria-label="Rating zones">
                                <div className="analyticsZone analyticsZoneComfort">
                                    <span className="analyticsZoneLabel">
                                        <i className="analyticsDot analyticsDotComfort" aria-hidden="true" />
                                        Comfortable
                                    </span>
                                    <span className="analyticsZoneRange">
                                        ≤ {formatNumber(zones.comfortMaxRating)}
                                    </span>
                                </div>
                                <div className="analyticsZone analyticsZoneStretch">
                                    <span className="analyticsZoneLabel">
                                        <i className="analyticsDot analyticsDotStretch" aria-hidden="true" />
                                        Stretch
                                    </span>
                                    <span className="analyticsZoneRange">
                                        {formatNumber(zones.stretchMinRating)}–{formatNumber(zones.stretchMaxRating)}
                                    </span>
                                </div>
                                <div className="analyticsZone analyticsZoneDanger">
                                    <span className="analyticsZoneLabel">
                                        <i className="analyticsDot analyticsDotDanger" aria-hidden="true" />
                                        Too hard
                                    </span>
                                    <span className="analyticsZoneRange">
                                        ≥ {formatNumber(zones.dangerFromRating)}
                                    </span>
                                </div>
                            </div>
                            {history.available ? (
                                <p className="analyticsLine">
                                    {formatNumber(history.contests)} contests · peak{" "}
                                    {formatNumber(history.peakRating)} · last change {formatSigned(history.lastDelta)} ·
                                    last 30 days {formatSigned(history.deltaLast30Days)}
                                </p>
                            ) : null}
                            {bandRows.length ? (
                                <div className="analyticsSubsection analyticsBandSection">
                                    <div className="analyticsSectionHead">
                                        <h3 className="analyticsLabel">Rating bands</h3>
                                        <span className="analyticsSectionMeta">
                                            {formatNumber(ratingBands.activeBands)} active bands
                                        </span>
                                    </div>
                                    <div className="analyticsBandList">
                                        {bandRows.map((row) => {
                                            const { band } = row;
                                            const rating = toNumber(band.rating);
                                            const range = rating != null
                                                ? `${rating}–${rating + 99}`
                                                : "—";
                                            return (
                                                <div
                                                    key={row.key}
                                                    className={`analyticsBandRow analyticsBandRow${row.key === "weakest" ? "Weak" : "Strong"}`}
                                                    title={`${row.label} rating band: ${formatNumber(band.solved)} solved out of ${formatNumber(band.attempted)} attempted (${formatPercent(band.solveRate)} solve rate)`}
                                                >
                                                    <span className="analyticsBandMain">
                                                        <strong className="analyticsBandRange">{range}</strong>
                                                        <em className="analyticsBandMeta">
                                                            {row.label} · {formatNumber(band.solved)}/{formatNumber(band.attempted)} solved
                                                        </em>
                                                    </span>
                                                    <span className="analyticsBandRate">
                                                        {formatPercent(band.solveRate)}
                                                    </span>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>
                            ) : null}
                        </>
                    ) : (
                        <p className="analyticsEmptyState">
                            {skill.reason || "Not enough rated attempts to fit the solve-probability curve."}
                        </p>
                    )}
                </section>

                <section className="analyticsSection analyticsRiskSection" aria-label="Failure mix and momentum">
                    <div className="analyticsSectionHead">
                        <h3 className="analyticsLabel">Failure mix</h3>
                        <span className="analyticsSectionMeta">{formatNumber(failures.failedSubmissions)} failed</span>
                    </div>

                    {failureVerdicts.length ? (
                        <ul className="analyticsFailureList">
                            {failureVerdicts.slice(0, 4).map((entry, index) => {
                                const barWidth = (entry.count / maxFailureCount) * 100;
                                const label = VERDICT_LABELS[entry.verdict] || titleCase(entry.verdict);
                                const title = [
                                    `${formatNumber(entry.count)} ${label} failures`,
                                    entry.share != null ? `${formatPercent(entry.share)} of all submissions` : null,
                                ].filter(Boolean).join(" · ");
                                return (
                                    <li
                                        key={entry.verdict}
                                        className="analyticsFailureRow"
                                        title={title}
                                    >
                                        <span className="analyticsFailureName">{label}</span>
                                        <span className="analyticsFailureTrack">
                                            <span
                                                className={`analyticsFailureFill${index === 0 ? " analyticsFailureFillPrimary" : ""}`}
                                                style={{ width: `${Math.max(4, barWidth)}%` }}
                                            />
                                        </span>
                                        <span className="analyticsFailureValue">
                                            <strong>{formatNumber(entry.count)}</strong>
                                            {entry.share != null ? (
                                                <em>{formatPercent(entry.share)}</em>
                                            ) : null}
                                        </span>
                                    </li>
                                );
                            })}
                        </ul>
                    ) : (
                        <p className="analyticsEmptyState">No failed submissions in the sample.</p>
                    )}

                    {hasFailures ? (
                        <p className="analyticsLine">
                            {formatNumber(failures.pretestFailures)} failed before the final tests ·{" "}
                            {formatNumber(failures.systemTestFailures)} failed in final tests ·{" "}
                            {formatNumber(failures.avgPassedTestsOnFailure, 1)} tests passed on average before failing
                        </p>
                    ) : null}

                    <div className="analyticsSubsection">
                        <div className="analyticsSectionHead">
                            <h3 className="analyticsLabel">Momentum</h3>
                            <span className="analyticsSectionMeta">{lastActiveLabel}</span>
                        </div>
                        {hasRecentActivity ? (
                            <div className="analyticsMomentumGrid">
                                {momentumStats.map((stat) => (
                                    <div
                                        key={stat.key}
                                        className="analyticsMomentumItem"
                                        title={stat.title}
                                    >
                                        <span className="analyticsMomentumLabel">{stat.label}</span>
                                        <strong className="analyticsMomentumValue">{stat.value}</strong>
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <p className="analyticsLine">No rated activity recorded in the last 90 days.</p>
                        )}
                    </div>
                </section>

                <section className="analyticsSection analyticsTopicSection" aria-label="Topic signals and tutor coverage">
                    <div className="analyticsSectionHead">
                        <h3 className="analyticsLabel">Topic signals</h3>
                        <span className="analyticsSectionMeta">
                            {formatNumber(topicSignals.attemptedTopics)} topics attempted
                        </span>
                    </div>

                    {weakestTopics.length ? (
                        <>
                            <div className="analyticsTopicBlock">
                                <span className="analyticsMicroLabel">Weakest · level / gap</span>
                                <div className="analyticsTopicList">
                                    {weakestTopics.slice(0, 3).map((topic) => {
                                        const weakness = toNumber(topic.weaknessScore);
                                        return (
                                            <div
                                                key={topic.topic}
                                                className="analyticsTopicRow"
                                                title={`${formatNumber(topic.attempted)} attempted, ${formatNumber(topic.solved)} solved, ${formatPercent(topic.solveRate)} solve rate`}
                                            >
                                                <span className="analyticsTopicMain">
                                                    <span className="analyticsTopicName">
                                                        {formatTopic(topic.topic)}
                                                    </span>
                                                    <span className="analyticsTopicMeta">
                                                        {formatNumber(topic.attempted)} attempted ·{" "}
                                                        {formatPercent(topic.solveRate)} solve rate
                                                    </span>
                                                </span>
                                                <span className="analyticsTopicNums">
                                                    <strong>{formatNumber(topic.ability)}</strong>
                                                    {weakness != null ? (
                                                        <em>
                                                            {weakness > 0
                                                                ? `−${formatNumber(weakness)}`
                                                                : `+${formatNumber(Math.abs(weakness))}`}
                                                        </em>
                                                    ) : null}
                                                </span>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>

                            {strongestTopics.length ? (
                                <div className="analyticsTopicBlock">
                                    <span className="analyticsMicroLabel">Strongest · level</span>
                                    <div className="analyticsStrengthList">
                                        {strongestTopics.slice(0, 4).map((topic) => (
                                            <span
                                                key={topic.topic}
                                                className="analyticsStrength"
                                                title={`${formatNumber(topic.attempted)} attempted, ${formatPercent(topic.solveRate)} solve rate`}
                                            >
                                                {formatTopic(topic.topic)} <em>{formatNumber(topic.ability)}</em>
                                            </span>
                                        ))}
                                    </div>
                                </div>
                            ) : null}
                        </>
                    ) : (
                        <p className="analyticsEmptyState">
                            Not enough attempts in any topic to fit a topic-specific ability yet.
                        </p>
                    )}

                    <div className="analyticsSubsection">
                        <div className="analyticsSectionHead">
                            <h3 className="analyticsLabel">Tutor coverage</h3>
                            <span className="analyticsSectionMeta">
                                {formatNumber(tutor.tutorSolvedProblems)} solved
                            </span>
                        </div>
                        {hasTutorData ? (
                            <>
                                <div className="analyticsCoverageLine">
                                    <strong>{formatPercent(tutor.coverage)}</strong>
                                    <span>
                                        You also solved {formatNumber(tutor.commonSolvedProblems)} of{" "}
                                        {formatNumber(tutor.tutorSolvedProblems)} tutor-solved problems
                                    </span>
                                </div>
                                <div className="analyticsProgressTrack" aria-hidden="true">
                                    <div
                                        className="analyticsProgressFill"
                                        style={{ width: `${coverageWidth}%` }}
                                    />
                                </div>
                                <p className="analyticsLine">
                                    {formatNumber(tutor.newProblems)} new ·{" "}
                                    {formatNumber(tutor.previouslyFailedProblems)} failed before ·{" "}
                                    {formatNumber(tutor.neverAttemptedProblems)} never tried
                                </p>
                                {gapItems.length ? (
                                    <p className="analyticsLine analyticsGapLine">
                                        <span>Missing vs tutor</span>
                                        <span className="analyticsGapList">
                                            {gapItems.map((item, index) => (
                                                <span key={`${item}-${index}`}>{item}</span>
                                            ))}
                                        </span>
                                    </p>
                                ) : null}
                            </>
                        ) : (
                            <p className="analyticsEmptyState">
                                No tutor-solved problems are available to compare with yet.
                            </p>
                        )}
                    </div>
                </section>
            </div>

            {recommendations.length ? (
                <div className="analyticsNext">
                    <div className="analyticsNextHead">
                        <h3 className="analyticsLabel">Next up</h3>
                        <span className="analyticsSectionMeta">Ranked practice priorities</span>
                    </div>
                    <div className="analyticsNextList">
                        {recommendations.slice(0, 3).map((problem, index) => {
                            const probability = clamp(
                                toNumber(problem.predictedSolveProbability) ?? 0,
                                0,
                                1
                            );
                            const probabilityWidth = clamp(probability * 100, 4, 100);
                            const href = `https://codeforces.com/contest/${problem.contestId}/problem/${problem.index}`;
                            return (
                                <a
                                    key={problem.key || `${problem.contestId}-${problem.index}`}
                                    className="analyticsNextItem"
                                    href={href}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    title={problem.reason || `Open ${problem.name} on Codeforces`}
                                    aria-label={`Open problem ${problem.name} on Codeforces. ${formatPercent(probability)} predicted chance to solve.`}
                                >
                                    <span className="analyticsNextTop">
                                        <span className="analyticsNextIndex" aria-hidden="true">
                                            {String(index + 1).padStart(2, "0")}
                                        </span>
                                        <span className="analyticsNextArrow" aria-hidden="true">↗</span>
                                    </span>
                                    <strong className="analyticsNextName">{problem.name}</strong>
                                    <span className="analyticsNextMeta">
                                        <span>{formatNumber(problem.rating)}</span>
                                        <i aria-hidden="true" />
                                        <span>{formatTopic(problem.topic || "mixed")}</span>
                                    </span>
                                    {problem.reason ? (
                                        <span className="analyticsNextReason">{problem.reason}</span>
                                    ) : null}
                                    <span className="analyticsNextChance">
                                        <span className="analyticsNextChanceHead">
                                            <span>Predicted solve chance</span>
                                            <strong>{formatPercent(probability)}</strong>
                                        </span>
                                        <span className="analyticsNextChanceTrack" aria-hidden="true">
                                            <span style={{ width: `${probabilityWidth}%` }} />
                                        </span>
                                    </span>
                                </a>
                            );
                        })}
                    </div>
                </div>
            ) : null}

            <footer className="analyticsFooter">
                <span>
                    {analytics.version
                        ? `Evidence model ${analytics.version} · computed from Codeforces history.`
                        : "Computed from Codeforces history."}
                </span>
                <a
                    className="analyticsSourceLink"
                    href={ANALYSIS_METHODOLOGY_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="Read the full analysis methodology on GitHub"
                >
                    Methodology
                    <span aria-hidden="true">↗</span>
                </a>
            </footer>
        </section>
    );
}
