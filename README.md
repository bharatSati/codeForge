# CodeForge

**CodeForge is a Codeforces practice-sheet generator and coaching dashboard.** It compares your Codeforces submission history with a stronger friend/tutor, finds problems in their history that you have not solved, groups those problems by rating or topic, and uses an AI provider chain (Groq first, Gemini fallback) to turn your failure patterns into a personalised improvement report.

> **Status:** early-stage personal project. The core flow works and the frontend builds, but the project does not yet have comprehensive automated tests, CI, authentication, or a database of saved analyses. See [Known limitations](#12-known-limitations).

---

## Table of contents

1. [What is CodeForge?](#1-what-is-codeforge)
2. [The two modes: EPSILON and DELTA](#2-the-two-modes-epsilon-and-delta)
3. [What the user sees](#3-what-the-user-sees)
4. [End-to-end user process](#4-end-to-end-user-process)
5. [How the analysis works](#5-how-the-analysis-works)
6. [API reference](#6-api-reference)
7. [Data model](#7-data-model)
8. [Architecture and tech stack](#8-architecture-and-tech-stack)
9. [Project structure](#9-project-structure)
10. [Running the project locally](#10-running-the-project-locally)
11. [Configuration, limits, and privacy](#11-configuration-limits-and-privacy)
12. [Known limitations](#12-known-limitations)
13. [Roadmap](#13-roadmap)
14. [FAQ](#14-faq)
15. [Credits and licence](#15-credits-and-licence)

---

## 1. What is CodeForge?

### The short version

CodeForge answers a simple question:

> **"I want to improve at competitive programming. Which Codeforces problems should I solve next, and why?"**

You give CodeForge two Codeforces handles:

- **You** — the person who wants to improve.
- **A friend/tutor** — someone whose problem history you want to use as a benchmark.

CodeForge then:

1. Downloads both users' public Codeforces submission histories, the analysed player's contest-rating history, and global problem metadata.
2. Builds a **computed player model**: solve outcomes, first-try solves, attempt counts, near misses, contest-vs-practice performance, failure modes, momentum, and a 1PL skill estimate.
3. Builds a practice list from problems in **your tutor's history that you have not solved**, ranked by predicted solve probability, topic gap, and tutor effort.
4. Groups that list either by **problem rating** (EPSILON) or by **topic/tag** (DELTA), with the best recommendations first.
5. Returns the practice sheet immediately so the dashboard opens without waiting for AI.
6. In the background, sends the computed evidence pack to an **AI provider chain** (**Groq** first, **Gemini** as fallback), which writes an overall assessment and a per-rating or per-topic analysis. The dashboard shows a loading state while this runs, an error with retry if it fails, and the finished analytics/advice when it succeeds.
7. Shows the result as a wide, theme-aware dashboard with a rating/topic selector, progress indicator, written advice, a clustered problem grid, and a top-users side rail.

### The problem it solves

Codeforces has tens of thousands of problems. A motivated user can easily get lost:

- Which rating range is currently too hard?
- Which topic is the real weakness: DP, graphs, number theory, implementation?
- Are failures happening early (wrong approach) or late (edge cases, optimisation)?
- Which problems has a stronger friend solved that would be a good next step?
- What should the next 20 practice problems be?

Most existing tools show statistics. CodeForge tries to turn statistics into a **practice plan** and a **diagnosis**.

### Who it is for

- Competitive programmers preparing for contests.
- Students following a mentor or senior's problem-solving path.
- Anyone who wants a structured, rating-aware or topic-aware practice sheet.
- Users comfortable enough with Codeforces to have a public submission history.

### What CodeForge is not

- It is **not a judge** — it does not compile or run code.
- It is **not a course** — it does not teach topics from scratch.
- It is **not a replacement for a coach** — the AI analysis is advisory and can be wrong.
- It is **not affiliated with Codeforces, Google, or Vercel**.

---

## 2. The two modes: EPSILON and DELTA

The landing page presents two modes. Both use the same user/tutor comparison, but they slice the data differently.

| | **EPSILON** | **DELTA** |
|---|---|---|
| Focus | Problem **rating** | Problem **topic/tag** |
| Failure analysis grouped by | Rating bucket (800, 900, 1000, …) | Codeforces tag (implementation, dp, graphs, …) |
| Practice sheet grouped by | Rating | Topic |
| Selector shows | Only ratings that have problems | Only topics that have problems |
| Advice shown | One analysis block per selected rating | One analysis block per selected topic |
| Route | `/epsilon` | `/delta` |
| Sheet endpoint | `/ratedQuestions/:user/:tutor` | `/topicWiseCF/:user/:tutor` |
| Analysis endpoint | `/ratedQuestions/:user/:tutor/analysis` | `/topicWiseCF/:user/:tutor/analysis` |
| Usage counter | `epsilon_count` | `delta_count` |

A useful way to think about it:

- **EPSILON** answers: *"At which rating do I break down, and what should I solve around that rating?"*
- **DELTA** answers: *"Which topics are weak, and what should I solve inside each topic?"*

---

## 3. What the user sees

### 3.1 Landing page (`/`)

- A fixed, glassy navigation bar with a `CodeForge` wordmark, where `Forge` carries the brand red.
- Large **CODE FORGE** hero text; hovering inverts the red/white colours.
- A tagline explaining that EPSILON is rating-wise and DELTA is topic-wise.
- Pill navigation links: **EPSILON**, **DELTA**, **CONTACT ME** (LinkedIn). The active route gets a red label, a soft red pill, and a short red underline; external links carry a small arrow.
- A sun/moon switch on the right toggles the whole app between dark and light themes.
- On mobile, the links collapse into a hamburger menu; the theme switch stays visible.

The navigation bar is shared by every page. It uses a translucent blurred surface with a hairline border and a soft shadow, so page content scrolls underneath it without a hard seam. The theme switch persists the choice in `localStorage`. On a first visit the app opens in its dark CodeForge palette; choosing light is remembered across reloads. The stored choice is applied before React mounts to avoid a flash of the wrong theme.

No login is required. The app has no user accounts.

### 3.2 Details form (`/enterDetails`)

The form is a minimal, centered layout with labelled fields and one primary action. The page is fully theme-aware: the same layout works on the dark and light palettes, with a restrained red accent that matches the project's CodeForge colour language. It asks for two handles:

- **Your Codeforces handle** — your own handle.
- **Friend or tutor handle** — the tutor/benchmark handle.

The URL can pre-fill the friend field:

```text
/enterDetails?friend=tourist&flag=true
```

`flag` controls the mode:

- `flag=true` → EPSILON (rating-wise)
- `flag=false` → DELTA (topic-wise)

On submit:

1. Both fields are validated as non-empty.
2. A loading state is shown (`WORKING...`).
3. The browser calls the backend.
4. On success, the result is stored in React context and the user is redirected to `/epsilon` or `/delta`.
5. On failure, a toast notification shows the error message.

### 3.3 Analysis sheet (`/epsilon` or `/delta`)

The sheet is a wide dashboard on the active theme canvas that uses the full viewport width with generous gutters. It opens with a two-column profile header, followed by a sticky control bar for the selector and progress, then a main report panel (analysis + problem grid) beside a top-users side rail. Hierarchy comes from clean borderless surfaces, strong text contrast, consistent spacing, and tight typography. A single brand-red token (`#ff4500`, the same red used by the navbar wordmark) is threaded through the accent dots, selected state, progress, and hover states, while staying an accent rather than a dominant colour. Both themes share one set of CSS custom properties in `index.css`, so switching the `data-theme` attribute re-skins the whole app without duplicating component styles.

#### Profile header

On wide screens this is a two-column band: identity on the left, overall assessment on the right. It stacks on smaller screens.

- A large Codeforces avatar with a soft blurred glow, a thin gradient ring, and a low-opacity ambient backdrop of the same image behind the header.
- The handle.
- A small mode label (`EPSILON · RATING-WISE ANALYSIS` or `DELTA · TOPIC-WISE ANALYSIS`) with a red accent dot.
- An `Overview` label above the AI's overall assessment (`parsed[0]`), rendered with preserved line breaks.

#### Control bar

A single translucent, borderless toolbar spans the content width: the selector fills the left side and the progress indicator sits on the right. Its depth comes from a blurred backdrop and a soft shadow rather than a hard outline. On desktop it sticks to the top while the report scrolls; on smaller screens it becomes static and the two controls stack.

**Rating/topic selector**

- **EPSILON:** buttons for rating values such as `800`, `900`, … Only ratings that actually contain problems are shown.
- **DELTA:** buttons for topics such as `implementation`, `dp`, `graphs`, … Only topics that actually contain problems are shown.

Selecting a button changes:

- The analysis panel (with a short fade-in).
- The problem grid underneath (cards animate in).

Ratings render as equal-width segments inside one rounded track. Topics wrap as chips inside the same track. On narrow screens the track scrolls horizontally with a soft edge fade. The selected button is shown as a solid brand-red pill with white text and a soft red glow. The first selected value is `800` for EPSILON and `Implementation` for DELTA.

**Progress indicator**

Shown as a label, a large percentage, a thin red progress bar, and a coverage count:

```text
Progress                        30%
──────────────────────────────────────
12 of 40 covered
```

Where:

- `userCompleted` is the number of problems the tutor has solved that the user has **also** solved.
- `total` is the number of problems in the comparison set (shared solved problems plus tutor-solved problems that are new to the user).

In other words, it is a rough measure of **how much of the tutor's solved set the user has covered**.

#### Analysis panel

- **EPSILON:** shows the AI analysis for the currently selected rating.
- **DELTA:** shows the AI analysis for the currently selected topic.

The sheet opens as soon as the practice-sheet request finishes. The AI analysis and analytics are requested separately from the companion `/analysis` endpoint:

- While that request is running, the profile overview, analytics panel, and advice box show a subtle loading state (skeletons and an indeterminate progress bar).
- If every configured AI provider fails, those sections show the error message and a **Try again** button; the practice problem grid remains usable.
- When the analysis succeeds, the overview, analytics panel, and advice update in place.

The analysis is stored in `parsed[1]` and indexed by rating or topic. Changes are announced politely to assistive technology.

#### Problem grid

Problems are clustered into a responsive card grid — up to three columns on wide screens, then two, then one on mobile. Each card shows:

- A two-digit index badge.
- A direct link to the Codeforces problem.
- The **tutor's** success rate on that problem.
- An `Open` link to the tutor's submission, or `—` when no solution is available.

Important: the acceptance ratio is **not** the global Codeforces acceptance rate. It is calculated from the tutor's own attempts:

```text
tutor correct attempts / (tutor correct attempts + tutor incorrect attempts) × 100
```

This gives an idea of how difficult the problem was for the tutor, not for the whole community.

#### Top users

CodeForge shows 10 randomly selected profiles from a hard-coded snapshot of strong Codeforces users in a compact, sticky side rail on wide screens. When the layout collapses, the rail becomes a two-column list below the report, then a single column on mobile.

Each row shows:

- Avatar
- Handle
- Rank
- Small **EPSILON** and **DELTA** actions

Clicking one of those buttons opens the details form with the friend handle pre-filled. The user still has to enter their own handle.

### 3.4 Accessibility

The interface is built with keyboard and assistive-technology users in mind:

- **Semantic landmarks and headings.** Pages use `header`, `nav`, `main`, `section`, and a single page-level `h1`, with visible or visually hidden headings for each major area.
- **Real links and buttons.** Navigation uses React Router links, form submission uses a real `<button type="submit">`, rating/topic selectors use buttons with `aria-pressed`, and top-user actions are links. No clickable `<div>` elements are used for interaction.
- **Labelled form controls.** Both Codeforces handle inputs have associated `<label>` elements, stable `id`s, `aria-required`, autocomplete disabled, and a proper form submit flow that works with the Enter key.
- **Keyboard support.** The mobile menu button exposes `aria-expanded` and `aria-controls`; the mobile menu is removed from the accessibility tree when closed and closes on Escape; all controls are reachable with Tab and usable with Enter/Space.
- **Theme switch.** The light/dark control is a real button with `role="switch"` and `aria-checked`, so assistive technology announces whether dark mode is on; it is keyboard operable and persists the preference.
- **Visible focus.** High-contrast focus states are applied to links and buttons via `:focus-visible`; the form inputs use a clean red accent underline and a red label state instead of a boxed outline.
- **Skip link.** A "Skip to main content" link appears on keyboard focus and targets the current page's `<main id="main-content">`.
- **Progress and advice announcements.** Progress uses `role="status"`, loading uses an `aria-live` status message, and advice changes are announced politely.
- **Problem-list semantics.** The problem grid exposes list and list-item roles so screen readers can understand its structure.
- **Reduced motion.** Transitions and smooth scrolling are reduced when the user has `prefers-reduced-motion: reduce` enabled.
- **Image alternatives.** The user avatar has a descriptive `alt`; decorative top-user avatars use an empty `alt`.
- **Accessible loading state.** Lazy-loaded pages have a `Suspense` fallback with a live status message instead of a blank screen.

---

## 4. End-to-end user process

```mermaid
sequenceDiagram
    autonumber
    actor U as User
    participant FE as React Frontend
    participant BE as Express Backend
    participant CF as Codeforces API
    participant AI as Groq / Gemini
    participant DB as MongoDB

    U->>FE: Open landing page
    U->>FE: Choose EPSILON or DELTA
    U->>FE: Enter own handle + tutor handle
    FE->>BE: GET /ratedQuestions/:user/:tutor<br/>or /topicWiseCF/:user/:tutor
    BE->>CF: user.info?handles=user;tutor
    CF-->>BE: Profiles, ratings, avatars
    BE->>CF: user.status?handle=user (full history)
    BE->>CF: user.status?handle=tutor (full history)
    CF-->>BE: Submission histories
    BE->>CF: user.rating?handle=user (cached)
    BE->>CF: problemset.problems (cached)
    CF-->>BE: Rating history + global problem metadata
    BE->>BE: Build problem states + 1PL skill model
    BE->>BE: Build topic/rating profiles + failure modes
    BE->>BE: Rank tutor problems not solved by user
    BE->>BE: Cache prepared evidence context (short TTL)
    BE-->>FE: Practice sheet + sheetId (analysisPending: true)
    FE->>FE: Store sheet in React context
    FE-->>U: Open dashboard immediately with loading analytics
    FE->>BE: GET /ratedQuestions/:user/:tutor/analysis<br/>or /topicWiseCF/:user/:tutor/analysis
    BE->>BE: Read cached evidence context
    BE->>AI: Prompt with computed evidence pack
    AI-->>BE: Two-part JSON analysis
    Note over AI: Groq is tried first;<br/>Gemini is the fallback.<br/>No fabricated analysis.
    BE->>DB: Increment epsilon_count / delta_count
    BE-->>FE: Analysis + analytics + recommendations
    FE-->>U: Replace loading state with analytics and advice
```

### Step-by-step

1. **Choose a mode.** EPSILON for rating-wise analysis, DELTA for topic-wise analysis.
2. **Enter both handles.** The user handle is the person being analysed. The friend handle is the benchmark.
3. **Fetch profiles.** The backend asks Codeforces for both profiles in one request.
4. **Fetch submissions and metadata.** The backend requests both users' full public submission histories, the analysed user's contest-rating history, and the global problemset.
5. **Filter submissions.** Only **rated programming** problems are considered. Unrated problems are skipped.
6. **Build the player model.** Every encountered problem becomes a solve/fail outcome. The engine fits a 1PL logistic model, builds rating/topic profiles, separates early-idea failures from late-stage and contest-pressure failures, and measures momentum.
7. **Analyse the tutor's history.** The backend builds a set of problems the tutor has attempted or solved, excluding problems the user has already solved, and ranks the best next problems.
8. **Compute the practice sheet.** Problems are grouped by rating (EPSILON) or tag (DELTA), with the tutor's acceptance rate and submission link. The highest-ranked recommendations appear first.
9. **Return the sheet immediately.** The base endpoint responds with the practice data, a `sheetId`, and `analysisPending: true`, and caches the prepared evidence context server-side for a short time. The frontend stores the sheet in context and opens the dashboard right away.
10. **Generate the narrative in the background.** The sheet page requests the companion `/analysis` endpoint. The backend reads the cached context and sends the evidence pack to Groq first. If Groq is not configured, errors, or returns invalid JSON, the same prompt is sent to Gemini. If every configured provider fails, the analysis endpoint returns an AI-unavailable error instead of fabricated analysis, and the page shows an error with a retry action.
11. **Increment a usage counter.** MongoDB collections `epsilon_count` and `delta_count` track how many analyses have been generated successfully.
12. **Render analysis.** When the analysis response arrives, the overview, analytics panel, and advice update in place. The practice problem grid was already usable while it loaded.
13. **Interact.** The user switches rating/topic buttons; the advice and problem grid update instantly from the already-loaded data.

### 4.1 A concrete example

Suppose:

- The user is **alice**, currently around 1150.
- The tutor is **bob**, currently around 1550.

Alice opens `/enterDetails?flag=true`, enters `alice` and `bob`, and submits.

**EPSILON result:**

- The welcome card summarises Alice's failure patterns across ratings.
- The selector shows ratings such as `800`, `900`, `1000`, `1100`, `1200`, `1300`, and so on, but only where Bob has problems Alice has not solved.
- At `1200`, the advice might say that Alice's wrong answers pass many tests, suggesting edge-case or implementation issues rather than a completely wrong approach.
- The problem grid lists 1200-rated problems from Bob's history that Alice has not solved, each with Bob's personal acceptance ratio and a link to Bob's submission.

**DELTA result:**

- The welcome card summarises Alice's topic-level weaknesses.
- The selector shows only topics with available problems, such as `implementation`, `math`, `greedy`, and `dp`.
- Selecting `dp` shows DP-specific advice and a list of DP problems from Bob's history that Alice has not solved.
- A multi-tag problem may appear under more than one topic.

The exact numbers and advice depend on both users' live Codeforces histories and on the AI provider response.

---

## 5. How the analysis works

### 5.1 Data fetched from Codeforces

Four public Codeforces endpoints are used:

```text
GET https://codeforces.com/api/user.info?handles={user};{tutor}
GET https://codeforces.com/api/user.status?handle={handle}&from=1&count=1000000000
GET https://codeforces.com/api/user.rating?handle={user}
GET https://codeforces.com/api/problemset.problems
```

The first returns profile data, including current rating, maximum rating, rank, and avatar.

The second returns the user's submissions. CodeForge requests an extremely large count to get the full history in one call.

The third returns the analysed player's contest rating history. The fourth returns global problem metadata and solve counts, used to score practice recommendations. Both are cached in memory.

### 5.2 Which submissions are analysed

The **verdict counters** described in sections 5.3–5.5 still analyse only the user's **non-accepted** submissions:

```text
MEMORY_LIMIT_EXCEEDED
WRONG_ANSWER
TIME_LIMIT_EXCEEDED
COMPILATION_ERROR
RUNTIME_ERROR
```

Accepted (`OK`) submissions are not used to measure weakness in those counters. They are used to know which problems the user has already completed.

The **computed evidence engine** in section 5.8 uses both accepted and failed submissions. Every encountered problem becomes a binary solve outcome for the skill model, while verdicts, test sets, and attempt sequences explain why a failure happened.

Only problems with a `rating` field are included. Unrated problems are ignored by both paths.

### 5.3 Verdict statistics

For each verdict type, the backend accumulates:

| Field | Meaning |
|---|---|
| `verdictCount` | How many submissions ended with that verdict |
| `totalPassedTestCases` | Sum of `passedTestCount` across those submissions |
| `avgPassedTestCases` | `totalPassedTestCases / verdictCount` |

`passedTestCount` is used as a proxy for **how close the solution was**:

- **High average passed tests** → the idea is mostly right; failures are likely edge cases, constraints, or optimisation.
- **Low average passed tests** → the approach itself may be wrong or the rating may be too high.

### 5.4 Rating buckets (EPSILON)

Submissions are bucketed by:

```text
rating bucket = problem.rating / 100
```

For example, a 1200-rated problem goes into bucket `12`.

The AI analysis explicitly covers ratings **800 through 3500** (buckets 8 through 35). The practice-sheet arrays can technically hold other rating buckets, but the written rating analysis is generated for 800–3500.

### 5.5 Topic buckets (DELTA)

Each submission can contribute to **multiple topics** because a Codeforces problem can have multiple tags.

The topic list is fixed and ordered:

```text
implementation
math
brute force
sortings
binary search
two pointers
strings
bit manipulation
greedy
data structures
number theory
combinatorics
graphs
trees
dp
constructive algorithms
game theory
probabilities
geometry
interactive
```

The order matters because `questionArray` and `parsed[1]` are index-aligned with this list.

### 5.6 Building the practice sheet

The tutor's submissions are scanned to build the sheet.

A problem is excluded if the user has already accepted it. Otherwise, the problem is added to the tutor's set with:

- Contest ID
- Problem index
- Problem name
- Rating
- Tutor's submission ID (when available)
- Correct attempt count
- Incorrect attempt count

The tutor's personal acceptance rate is then calculated and formatted as a percentage string.

For DELTA, the problem is added to **every topic** in its tag list that appears in CodeForge's fixed topic list.

### 5.7 How the progress numbers are calculated

Two counters are maintained:

- `userCompleted` — how many tutor-solved problems the user has also solved.
- `total` — shared solved problems plus tutor-solved problems that are new to the user.

The dashboard displays:

```text
userCompleted / total
```

This is intended as a coverage indicator: **how much of the tutor's solved set the user already knows.**

### 5.8 Computed evidence engine

Before any AI call, `backend/services/analysisEngine.js` turns the raw histories into a player model. The code computes the facts; the language model only interprets them.

Inputs:

- `user.status` for both handles — every submission, including verdicts, test set, passed tests, time, memory, language, timestamp, and contest-vs-practice participant type.
- `user.rating` for the analysed player — contest rating history, rank, deltas, volatility, and recent contests. Cached for 10 minutes.
- `problemset.problems` — global solved counts and canonical problem metadata. Cached for 6 hours.

The engine builds:

- **Problem states** — one row per encountered problem: solved, first-try AC, attempts to AC, near misses, system-test failures, contest/practice outcomes, best accepted time, and language.
- **1PL skill model** — `P(solve problem of rating R) = lapse + (1 - 2*lapse) * sigmoid((ability - R) / scale)`, with a 2% lapse term. This yields an overall ability estimate, a first-try ability, separate contest and practice abilities, standard errors, confidence, a solve-probability curve, and comfort/stretch/danger rating zones derived analytically from the fitted curve. The lapse term stops one anomalous failure on an easy problem, or one lucky solve on a hard one, from dominating a large sample and inventing a weakness.
- **Rating profile** — 28 bands from 800 to 3500, with attempted/solved/unsolved counts, first-try rate, near-miss rate, average attempts to AC, contest/practice splits, and the model's predicted solve probability.
- **Topic profile** — 20 topics with the same counts plus a per-topic ability fit and a `weaknessScore` (overall ability minus topic ability).
- **Failure modes** — verdict mix, pretest vs system-test failures, and passed-test distribution.
- **Momentum** — recency, activity, solve velocity, gaps, and recent-form delta.
- **Rating history** — current/peak rating, recent deltas, volatility, trend, and recent contests.
- **Tutor comparison** — coverage, new problems, previously failed problems, never-attempted problems, rating/topic gaps, and a ranked list of recommended next problems with a predicted solve probability and a reason.

The recommended problems are also returned in the analysis API response as `recommendedProblems`, and the per-rating and per-topic problem buckets are ordered so the highest-ranked recommendations appear first. A compact UI-ready summary is returned as `analytics` from the companion analysis endpoint and rendered in the frontend analytics panel: ability and confidence, solve-probability curve, comfort/stretch/danger zones, recent form, contest-vs-practice gap, failure mix, topic signals, momentum, tutor coverage, rating history, and ranked recommendations. The prepared context is cached briefly in memory by `backend/services/analysisCache.js` so the base sheet endpoint can respond without waiting for AI and the analysis endpoint does not repeat Codeforces processing on the normal path.

### 5.9 AI-generated analysis

The backend uses a small provider chain implemented in `backend/services/aiAnalysis.js`:

```text
Priority 1: Groq (openai/gpt-oss-120b by default)
Priority 2: Gemini (gemini-3.8-flash by default)
```

The order is configurable with `AI_PROVIDER_ORDER`, and each model can be overridden with `GROQ_MODEL` and `GEMINI_MODEL`. If your provider account does not expose a configured model ID, set the matching model variable to one that is available on your account.

The AI receives the **computed evidence pack**, not raw source code and not the full submission list. The prompt includes:

- Player identity, current rating, peak rating, and rank.
- The 1PL ability estimates, confidence, standard errors, and comfort/stretch/danger zones.
- The full rating profile or topic profile with real solve/failure counts.
- Failure modes, momentum, rating-history statistics, and the tutor gap.
- A short list of recommended problems with predicted solve probability.
- Explicit instructions to separate early-idea failures from late-stage and contest-pressure failures, to respect confidence, and to label bands or topics with no attempts as insufficient data.
- Strict output-format and word-count instructions.

The pack is flattened for Groq's on-demand 8,000-token-per-minute limit: scalar evidence is compact JSON, and the rating/topic profiles are sent as CSV tables with short headers rather than pretty-printed nested objects. A full prompt is roughly 2.6k–3.4k tokens, leaving room for a complete 28-band or 20-topic answer.

The prompt asks for **one JSON object**:

```json
{
  "overall": "Overall assessment...",
  "items": [
    { "rating": 800, "analysis": "Per-rating analysis..." }
  ]
}
```

For DELTA, each item uses a `topic` key instead of `rating`. The service strips Markdown code fences, extracts the first complete JSON value, parses it, and normalises the result into the frontend contract:

```text
[0] Overall assessment (string)
[1] Per-rating or per-topic analysis (array of objects)
```

Both providers are called with JSON output mode enabled (`response_format` for Groq, `responseMimeType` for Gemini) to reduce malformed responses. Groq requests use the GPT-OSS reasoning controls (`reasoning_effort: low` by default, reasoning hidden from the response) and a 4,096-token completion budget. Low is deliberate: on the on-demand 8k-token-per-minute tier, the completion budget is part of the TPM check, and `medium` reasoning can exhaust the completion budget on a full 28-band report before valid JSON is emitted (Groq returns `json_validate_failed`). Keeping the prompt near 3.9k tokens and reasoning low leaves room for the full report. If Groq still rejects the JSON, the provider layer retries once with `low` reasoning and without `response_format` before falling back to Gemini. Transient HTTP errors (`429`, `500`, `502`, `503`, `504`) and network failures also get one automatic retry; `429` responses honour Groq's `retry-after` window (up to 30 seconds) so a second analysis within the same rate-limit minute can still succeed, while other transient errors retry after one second. Timeouts and client errors do not retry. Each provider request times out after 30 seconds, and the frontend aborts the analysis request after 80 seconds so the UI always reaches an error state instead of loading forever. The route responses also include an `aiProvider` field (`"groq"` or `"gemini"`) so the active provider is visible while debugging.

### 5.10 Provider failover and data-absence notes

There is **no rule-based or hard-coded analysis fallback**. For each `/analysis` request:

1. Groq is tried first when `GROQ_API_KEY` is configured.
2. If Groq is missing, fails, times out, or returns invalid/unusable JSON, Gemini is tried with the same prompt.
3. If every configured provider fails, the analysis endpoint returns `type: 4` with HTTP `502`, or HTTP `503` when no provider key is configured. The sheet page shows the error message from the response with a retry action while the practice problem grid remains available.

The AI is required to cover every analysed rating (`800`–`3500`, 28 entries) or every topic (20 entries). After parsing, the backend maps the model's items back onto that fixed order.

Two different notes cover missing text:

- If the evidence really has zero attempts for that band or topic, the item gets a neutral absence note:

```text
No rated attempts were recorded at this rating/topic.
There is not enough data to analyse your performance here.
```

- If the model omits a band or topic that **does** have attempts, the item gets a clearly labelled factual note built from the computed row (attempts, solves, failures, first-try rate, near-miss rate, ability, dominant verdict). It never claims the data is absent.

The normaliser also checks answer length. If more than half of the evidence-backed items are under 45 words, the response is treated as too brief and the next provider is tried. This keeps Groq from silently returning a low-detail report.

These notes are factual placeholders, not generated conclusions. All actual analytical prose comes from the configured AI provider.

### 5.11 Usage counters

After a successful analysis, the backend increments a counter in MongoDB:

- `epsilon_count` for EPSILON
- `delta_count` for DELTA

The operation is an upserted `$inc`, so the collection is created automatically on first use.

No per-user analysis is saved. The counters are the only writes to MongoDB in the current codebase.

### 5.12 Edge cases and how they behave

| Situation | Behaviour |
|---|---|
| A handle does not exist | Codeforces returns an error, and the API responds with a `type: 2` or `type: 3` error payload |
| A handle is unrated | Profile fields such as rating may be missing; the app is designed primarily for rated users |
| The user has few or no rated attempts | The skill model returns `available: false`; the AI must say the sample is too small instead of inventing a profile |
| The user has no accepted problems | The tutor's full history becomes the candidate practice set |
| The user has already solved everything the tutor solved | The practice sheet is empty, and the progress panel shows full coverage |
| The tutor attempted a problem but never solved it | The problem may still appear, with a low or `0%` acceptance ratio and no usable solution link |
| A problem has multiple tags | It appears in every matching DELTA topic |
| A problem is unrated | It is skipped entirely |
| The Codeforces API is down or rate-limits the server | The request fails with a generic error response |
| Groq or Gemini returns malformed JSON | That provider is treated as failed; the other provider is tried. If both fail, the analysis endpoint returns `type: 4` |
| No AI provider key is configured | The analysis endpoint returns HTTP `503` with a configuration error message |
| AI analysis fails while the sheet is open | The sheet stays usable; overview, analytics, and advice show an error with a **Try again** action |
| The sheet page remounts while analysis is loading | The frontend deduplicates the companion request by endpoint + `sheetId`, so React StrictMode does not send duplicate AI requests |
| The analysis cache entry expires before `/analysis` is called | The analysis endpoint recomputes the prepared sheet context from Codeforces before calling AI |
| The analysis page is refreshed | React context is cleared and the user is redirected to the details form |
| More than 5 requests are made in a minute | The API returns HTTP `429` |

---

## 6. API reference

Base URL used by the frontend:

- **Local development:** `VITE_API_URL` in `frontend/.env` → `http://localhost:5000`
- **Production:** `VITE_API_URL` set in the Vercel project → `https://codeforge-sn9n.onrender.com`

CORS allows the single frontend origin in `FRONTEND_ORIGIN`:

- Local default: `http://localhost:5173`
- Production: set `FRONTEND_ORIGIN` on the backend host to the deployed frontend URL.

### `GET /`

Health/landing endpoint.

**Response:**

```json
{
  "msg": "we are in v1 testing of codeforge"
}
```

### `GET /ratedQuestions/:user/:tutor`

Returns the **EPSILON** (rating-wise) practice sheet immediately, without waiting for AI. This is the fast base request that lets the dashboard open right away.

**Path parameters:**

| Parameter | Description |
|---|---|
| `user` | Codeforces handle of the person being analysed |
| `tutor` | Codeforces handle used as the benchmark |

**Success response:**

```jsonc
{
  "type": 1,
  "status": "sheet",
  "sheetId": "f0d9d7f4-6b9e-4d4a-9f0f-4a3f1d7c2b11",
  "user": "alice",
  "tutor": "bob",
  "analysisPending": true,
  "avatar": "https://userpic.codeforces.org/...",
  "userCompleted": 42,
  "total": 120,
  "ratedArray": [
    // Index = rating / 100.
    // Index 8 holds 800-rated problems, index 9 holds 900-rated problems, etc.
    [
      {
        "contestId": 1234,
        "index": "A",
        "question": "Problem Name",
        "solution": 123456789,
        "acceptanceRate": "87.5%"
      }
    ]
  ]
}
```

**Notes:**

- `sheetId` identifies this generated sheet and is used by the frontend to deduplicate the companion analysis request.
- `analysisPending: true` tells the client to request `/ratedQuestions/:user/:tutor/analysis`.
- The backend caches the prepared evidence context in memory for 15 minutes (max 200 entries) so the analysis request does not repeat Codeforces processing on the normal path.
- `ratedArray[r]` contains problems with rating `r * 100`. Each bucket is already sorted so the highest-ranked `recommendedProblems` appear first.
- `solution` is a Codeforces submission ID, or the string `"NA"` if no accepted submission was found.
- `acceptanceRate` is a string including the `%` sign.

### `GET /ratedQuestions/:user/:tutor/analysis`

Generates the **EPSILON** overview, per-rating analysis, analytics summary, and ranked recommendations. This request waits on the AI provider chain.

**Path parameters:** same as above.

**Success response:**

```jsonc
{
  "type": 1,
  "status": "analysis",
  "sheetId": "f0d9d7f4-6b9e-4d4a-9f0f-4a3f1d7c2b11",
  "aiProvider": "groq",
  "parsed": [
    "alice, your problem-solving data has been compiled...",
    [
      {
        "rating": 800,
        "analysis": "1. The dominant verdict at this rating is WRONG_ANSWER..."
      }
    ]
  ],
  "analytics": {
    "version": "skill-v1",
    "generatedAt": "2026-01-01T00:00:00.000Z",
    "player": {},
    "skill": {},
    "momentum": {},
    "failureModes": {},
    "topicSignals": {},
    "ratingBands": {},
    "tutor": {},
    "ratingHistory": {},
    "language": {},
    "recommendedProblems": [],
    "dataQuality": {}
  },
  "recommendedProblems": [
    {
      "contestId": 1234,
      "index": "B",
      "name": "Problem Name",
      "rating": 1400,
      "tags": ["dp", "greedy"],
      "topic": "dp",
      "predictedSolveProbability": 0.57,
      "recommendationScore": 0.81,
      "tutorAttempts": 2,
      "tutorSolved": true,
      "globalSolvedCount": 5321,
      "userAttempted": false,
      "userSolved": false,
      "userNearMiss": false,
      "reason": "in your target difficulty band; targets your dp gap"
    }
  ]
}
```

**Notes:**

- `parsed[0]` is the overall assessment.
- `parsed[1][0]` is the analysis for 800, `parsed[1][1]` for 900, and so on through 3500.
- `aiProvider` is `"groq"` or `"gemini"` and identifies which provider produced the analysis.
- `recommendedProblems` is the ranked list produced by the evidence engine. It contains the predicted solve probability, tutor effort, global solve count, and a short reason for each recommendation.
- `analytics` is the compact, UI-ready summary of the evidence engine used by the frontend analytics panel. It contains `player`, `skill`, `momentum`, `failureModes`, `topicSignals`, `ratingBands`, `tutor`, `ratingHistory`, `language`, `recommendedProblems`, and `dataQuality`. It is `null` only if evidence computation failed.
- If the prepared context is missing or expired, this endpoint recomputes it before calling AI.
- If every configured AI provider fails, this endpoint returns HTTP `502` (`type: 4`) or HTTP `503` when no provider key is configured.

### `GET /topicWiseCF/:user/:tutor`

Returns the **DELTA** (topic-wise) practice sheet immediately, without waiting for AI.

**Path parameters:** same as above.

**Success response:**

```jsonc
{
  "type": 1,
  "status": "sheet",
  "sheetId": "7a5c2f80-3e9d-41c1-9b52-0b0f7a4b6e21",
  "user": "alice",
  "tutor": "bob",
  "analysisPending": true,
  "avatar": "https://userpic.codeforces.org/...",
  "userCompleted": 42,
  "total": 120,
  "questionArray": [
    // Index-aligned with the fixed topic list.
    // Index 0 = implementation, index 1 = math, etc.
    [
      {
        "contestId": 1234,
        "index": "B",
        "question": "Problem Name",
        "rating": 1200,
        "solution": 123456789,
        "acceptanceRate": "66.67%"
      }
    ]
  ]
}
```

**Notes:**

- `questionArray[i]` contains problems for topic `i`. Each bucket is already sorted so the highest-ranked `recommendedProblems` appear first.
- A problem can appear in multiple topic arrays if it has multiple tags.

### `GET /topicWiseCF/:user/:tutor/analysis`

Generates the **DELTA** overview, per-topic analysis, analytics summary, and ranked recommendations.

**Path parameters:** same as above.

**Success response:**

```jsonc
{
  "type": 1,
  "status": "analysis",
  "sheetId": "7a5c2f80-3e9d-41c1-9b52-0b0f7a4b6e21",
  "aiProvider": "gemini",
  "parsed": [
    "alice, here is a structured evaluation...",
    [
      {
        "topic": "implementation",
        "analysis": "1. The dominant verdict in this topic is WRONG_ANSWER..."
      }
    ]
  ],
  "analytics": {
    "version": "skill-v1",
    "player": {},
    "skill": {},
    "momentum": {},
    "failureModes": {},
    "topicSignals": {},
    "ratingBands": {},
    "tutor": {},
    "ratingHistory": {},
    "language": {},
    "recommendedProblems": [],
    "dataQuality": {}
  },
  "recommendedProblems": [
    {
      "contestId": 1234,
      "index": "B",
      "name": "Problem Name",
      "rating": 1200,
      "tags": ["implementation"],
      "topic": "implementation",
      "predictedSolveProbability": 0.62,
      "recommendationScore": 0.79,
      "reason": "in your target difficulty band"
    }
  ]
}
```

**Notes:**

- `parsed[1]` is index-aligned with the 20-topic list.
- `recommendedProblems` has the same shape as in the EPSILON analysis response.
- `analytics` has the same shape as in the EPSILON analysis response.

### Error responses

The current error handling is not fully standardised. Depending on the failure:

```json
{
  "type": 2,
  "message": "Codeforces API comment"
}
```

```json
{
  "type": 3,
  "message": "Server Error"
}
```

```json
{
  "message": "Axios/network error message"
}
```

```json
{
  "type": 4,
  "message": "AI analysis is temporarily unavailable. Please try again in a moment."
}
```

AI failures return HTTP `502` when every configured provider fails, or HTTP `503` when no AI provider key is configured.

Common causes:

- Invalid or non-existent Codeforces handle.
- Codeforces API rate limiting or downtime.
- Every configured AI provider failing, timing out, or returning unusable JSON.
- No AI provider key configured.
- MongoDB counter failure (logged, but does not normally fail the request).

The global rate limiter can also return HTTP `429 Too Many Requests`.

### Rate limiting

The backend applies a global rate limiter:

| Setting | Value |
|---|---|
| Window | 1 minute |
| Limit | 5 requests per IP |
| Headers | `draft-8` standard headers |
| IPv6 subnet | `/56` |
| Proxy trust | `1` |

Because it is applied with `app.use(limiter)`, the limit covers **all routes**, including `/`.

---

## 7. Data model

### Verdict list

Index order is fixed:

```text
0 — MEMORY_LIMIT_EXCEEDED
1 — WRONG_ANSWER
2 — TIME_LIMIT_EXCEEDED
3 — COMPILATION_ERROR
4 — RUNTIME_ERROR
```

### Topic list

Index order is fixed:

```text
0  — implementation
1  — math
2  — brute force
3  — sortings
4  — binary search
5  — two pointers
6  — strings
7  — bit manipulation
8  — greedy
9  — data structures
10 — number theory
11 — combinatorics
12 — graphs
13 — trees
14 — dp
15 — constructive algorithms
16 — game theory
17 — probabilities
18 — geometry
19 — interactive
```

### Internal statistics shape

```js
verdictArray[verdictIndex] = {
  verdictCount,
  totalPassedTestCases,
  avgPassedTestCases
}

verdictRatingWise[ratingBucket][verdictIndex] = {
  verdictCount,
  totalPassedTestCases,
  avgPassedTestCases
}

verdictTopicWise[topicIndex][verdictIndex] = {
  verdictCount,
  totalPassedTestCases,
  avgPassedTestCases
}
```

These objects are summarised and sent to the active AI provider (Groq or Gemini) as part of the prompt.

### Frontend state

The frontend keeps the results in two React contexts:

- `RatedDataContext` — EPSILON result
- `TopicDataContext` — DELTA result

The data is **in memory only**. Refreshing the analysis page clears the context, and the page redirects back to the details form with a toast message.

---

## 8. Architecture and tech stack

```text
┌─────────────────────────────┐
│        Browser              │
│  React 19 + Vite 7          │
│  React Router 7             │
│  Axios + React Toastify     │
└──────────────┬──────────────┘
               │ HTTPS / JSON
               ▼
┌─────────────────────────────┐
│     Express 5 backend       │
│  Route handlers             │
│  Statistics engine          │
│  AI provider failover       │
│  express-rate-limit         │
└───────┬─────────┬───────────┘
        │         │
        │         └──────────────────────────┐
        ▼                                    ▼
┌───────────────┐          ┌─────────────────────────┐
│ Codeforces API│          │ Groq API (primary)      │
│ profiles      │          │ Gemini API (fallback)   │
│ submissions   │          └─────────────────────────┘
└───────────────┘
        │
        ▼
┌───────────────┐
│    MongoDB    │
│ epsilon_count │
│ delta_count   │
└───────────────┘
```

### Frontend

| Technology | Purpose |
|---|---|
| React 19 | UI |
| Vite 7 | Dev server and production build |
| React Router 7 | Client-side routing |
| Axios | HTTP requests to the backend |
| React Toastify | Success/error notifications |
| Context API | Sharing analysis results between pages |
| Plain CSS | Component styling; no CSS framework |

The app uses `React.lazy` for page-level code splitting, wrapped in a `Suspense` boundary with an accessible loading fallback.

### Backend

| Technology | Purpose |
|---|---|
| Node.js | Runtime |
| Express 5 | HTTP server and routing |
| Axios | Codeforces API calls |
| Mongoose | MongoDB connection and counter updates |
| Native `fetch` | Groq and Gemini REST calls with timeouts |
| express-rate-limit | Per-IP throttling |
| dotenv | Environment variable loading |
| cors | Cross-origin configuration |

### External services

| Service | Usage |
|---|---|
| Codeforces public API | Profile, submission, contest-rating, and problemset metadata |
| Groq (`openai/gpt-oss-120b` by default) | Primary natural-language analysis |
| Google Gemini (`gemini-3.8-flash` by default) | Fallback natural-language analysis |
| MongoDB | Usage counters only |
| Vercel | Frontend hosting (`vercel.json` SPA rewrite) |
| Render | Backend hosting (default URL, overridable via `VITE_API_URL`) |

---

## 9. Project structure

```text
codeforge/
├── backend/
│   ├── index.js                    # Express app, CORS, rate limiter, MongoDB connection
│   ├── .env.example                # Local environment template
│   ├── package.json
│   ├── package-lock.json
│   ├── config/
│   │   └── analysis.js             # Shared verdict list, topic list, rating bounds
│   ├── services/
│   │   ├── aiAnalysis.js           # Groq → Gemini failover, JSON extraction, errors
│   │   ├── analysisCache.js        # Short-lived in-memory cache for prepared sheet context
│   │   ├── analysisEngine.js       # 1PL skill model, topic/rating profiles, recommendations
│   │   ├── codeforcesData.js       # user.rating + problemset.problems caches
│   │   └── evidenceFormat.js       # Compact evidence formatting for prompts
│   ├── test/
│   │   ├── aiAnalysis.test.js      # Aggregation, normalisation, provider failover
│   │   └── analysisEngine.test.js  # Outcomes, logistic fit, evidence contract, prompts
│   └── routes/
│       ├── ratedQuestions.js       # EPSILON sheet + /analysis routes + rating stats
│       ├── ratedQuestionsAI.js     # Rating prompt + response normalisation
│       ├── topicWiseCF.js          # DELTA sheet + /analysis routes + topic stats
│       ├── topicWiseAI.js          # Topic prompt + response normalisation
│       └── topicWiseLC.js          # Empty placeholder; not mounted
│
├── frontend/
│   ├── index.html
│   ├── .env.example                # VITE_API_URL template
│   ├── .env                        # Local values (ignored by git)
│   ├── package.json
│   ├── package-lock.json
│   ├── vercel.json                 # SPA rewrite: all paths -> /
│   ├── vite.config.js
│   ├── eslint.config.js
│   └── src/
│       ├── main.jsx                # Providers + React root
│       ├── config.js               # API base URL resolution
│       ├── theme.js                # Theme context + storage key
│       ├── App.jsx                 # Routes: /, /enterDetails, /epsilon, /delta
│       ├── pages/
│       │   ├── landingPage.jsx     # Hero + navbar
│       │   ├── info.jsx            # Handle form + base sheet API call
│       │   └── sheet.jsx           # Dashboard shell + companion analysis request
│       ├── components/
│       │   ├── navbar.jsx          # Responsive navigation
│       │   ├── themeToggle.jsx     # Dark/light switch
│       │   ├── card1.jsx           # Profile header + overall AI assessment
│       │   ├── ratingPallete.jsx   # Rating/topic selector
│       │   ├── progressPallete.jsx # userCompleted / total
│       │   ├── adviceBox.jsx       # Per-rating/topic analysis text
│       │   ├── analyticsPanel.jsx  # Evidence-engine analytics dashboard
│       │   ├── questionPallete.jsx # Clustered problem grid
│       │   └── selectRandom.jsx    # Random top-user suggestions
│       ├── context/
│       │   ├── ThemeProvider.jsx   # Applies + persists the active theme
│       │   ├── ratedDataContext.jsx
│       │   └── topicDataContext.jsx
│       ├── componentsCSS/          # One CSS file per component/page
│       └── assets/                 # Icons
│
├── .gitignore
└── README.md
```

---

## 10. Running the project locally

### Prerequisites

- Node.js 20.19+ or 22.12+ (Vite 7 requires a recent Node version; this codebase has been used with Node 22)
- npm
- A Groq API key and/or a Google Gemini API key (at least one is required for AI analysis)
- A MongoDB connection string (only needed for usage counters)
- Internet access to reach the Codeforces API

### 10.1 Backend

```bash
cd backend
npm install
cp .env.example .env
```

Fill in `backend/.env`. A minimal local setup is:

```env
DB_CONNECTION=mongodb://...
GROQ_API_KEY=your-groq-api-key
GEMINI_API_KEY=your-google-gemini-api-key
PORT=5000
```

At least one AI key is required. If both are present, Groq is tried first and Gemini is the fallback. Existing deployments can keep `AI_API_KEY` for Gemini; `GEMINI_API_KEY` takes precedence when both are set.

Start the server in watch mode:

```bash
npm run dev
```

Or start it normally (used in production):

```bash
npm start
```

The server logs:

```text
DB CONNECTED Successfully
Server running on http://localhost:5000
```

Run the AI analysis tests (no network or API keys required) with:

```bash
npm test
```

### 10.2 Frontend

```bash
cd frontend
npm install
npm run dev
```

Vite serves the app on `http://localhost:5173` by default and reads the backend URL from `frontend/.env`.

### 10.3 Environment configuration

Create the local frontend env file once:

```bash
cd frontend
cp .env.example .env
```

`frontend/.env`:

```env
VITE_API_URL=http://localhost:5000
```

`frontend/.env` is ignored by git. Production uses the same variable, set in the Vercel project environment:

```env
VITE_API_URL=https://codeforge-sn9n.onrender.com
```

If `VITE_API_URL` is unset, the frontend falls back to `http://localhost:5000`.

The backend uses one CORS origin, read from `FRONTEND_ORIGIN`:

| Environment | Value |
|---|---|
| Local `backend/.env` | `http://localhost:5173` |
| Production host | The deployed frontend URL |

If `FRONTEND_ORIGIN` is unset locally, it defaults to `http://localhost:5173`.

### 10.4 Production build

```bash
cd frontend
npm run build
```

The production output is written to `frontend/dist`.

`frontend/vercel.json` rewrites every path to `/`, which lets React Router handle routes such as `/epsilon` and `/delta` after a refresh.

### 10.5 Deployment

**Frontend**

- Deploy `frontend/` to Vercel.
- Build command: `npm run build`
- Output directory: `dist`
- SPA rewrite is already configured in `vercel.json`.
- Set `VITE_API_URL` to the deployed backend URL in the Vercel project environment variables.

**Backend**

- Deploy `backend/` to a Node host such as Render.
- Start command: `npm start`
- Set `DB_CONNECTION`, `GROQ_API_KEY` and/or `GEMINI_API_KEY`, and `PORT` (Render supplies `PORT` automatically).
- Set `FRONTEND_ORIGIN` to the deployed frontend URL.
- If the backend URL changes, update `VITE_API_URL` in Vercel.

---

## 11. Configuration, limits, and privacy

### Environment variables

| Variable | Service | Required | Purpose |
|---|---|---|---|
| `DB_CONNECTION` | Backend | Yes, for intended operation | MongoDB connection string for usage counters; counter failures are caught and logged |
| `GROQ_API_KEY` | Backend | One AI key required | Groq API key; the primary analysis provider |
| `GEMINI_API_KEY` | Backend | One AI key required | Google Gemini API key; the fallback provider |
| `AI_API_KEY` | Backend | Optional | Legacy alias for `GEMINI_API_KEY`; `GEMINI_API_KEY` takes precedence |
| `AI_PROVIDER_ORDER` | Backend | Optional | Comma-separated provider order; defaults to `groq,gemini` |
| `GROQ_MODEL` | Backend | Optional | Groq model ID; defaults to `openai/gpt-oss-120b` |
| `GEMINI_MODEL` | Backend | Optional | Gemini model ID; defaults to `gemini-3.8-flash` |
| `AI_TIMEOUT_MS` | Backend | Optional | Per-provider request timeout; defaults to `30000` (30 seconds) |
| `GROQ_REASONING_EFFORT` | Backend | Optional | GPT-OSS reasoning effort: `low`, `medium`, or `high`; defaults to `low` so the 4,096-token completion budget fits the 8k TPM limit |
| `GROQ_MAX_COMPLETION_TOKENS` | Backend | Optional | Groq completion budget; defaults to `4096`, sized so prompt + budget fits the on-demand 8k TPM limit |
| `GEMINI_MAX_OUTPUT_TOKENS` | Backend | Optional | Gemini output budget; defaults to `16384` |
| `SKILL_RECENCY_HALF_LIFE_DAYS` | Backend | Optional | Half-life for recency-weighted skill fitting; defaults to `180` |
| `SKILL_MAX_STATES_PER_FIT` | Backend | Optional | Cap on states used per logistic fit; defaults to `4000` |
| `SKILL_SOLVE_LAPSE` | Backend | Optional | Lapse/guess floor for the 1PL solve curve, between `0` and `0.1`; defaults to `0.02` |
| `PROBLEMSET_CACHE_TTL_MS` | Backend | Optional | `problemset.problems` cache TTL; defaults to 6 hours |
| `RATING_CACHE_TTL_MS` | Backend | Optional | `user.rating` cache TTL; defaults to 10 minutes |
| `PORT` | Backend | Recommended | HTTP port; defaults to `5000` locally |
| `FRONTEND_ORIGIN` | Backend | Optional | Single frontend origin allowed by CORS; defaults to `http://localhost:5173` |
| `VITE_API_URL` | Frontend | Optional | Backend API base URL; set in `frontend/.env` locally and in the Vercel project in production |

Local environment templates are provided at `backend/.env.example` and `frontend/.env.example`.

### Performance characteristics

A sheet generation now uses two requests:

**Base sheet request** (`GET /ratedQuestions/:user/:tutor` or `/topicWiseCF/:user/:tutor`):

- 1 Codeforces `user.info` request (both handles).
- 2 Codeforces `user.status` requests (one per handle).
- 1 Codeforces `user.rating` request for the analysed user (cached 10 minutes).
- 1 Codeforces `problemset.problems` request behind a 6-hour cache.
- One in-memory evidence build: problem states, a logistic skill fit, topic/rating profiles, and recommendation ranking.
- Stores the prepared context in the short-lived analysis cache and returns the practice sheet immediately.

**Companion analysis request** (`GET .../analysis`):

- Reads the prepared context from the 15-minute in-memory cache (recomputing only if the entry is missing or expired).
- 1 Groq generation request; if Groq fails, 1 Gemini generation request as fallback.
- 1 MongoDB counter update.

The generated analysis is **not persisted**. The frontend keeps the analysis request deduplicated for the current sheet in the browser session, and the server keeps the prepared sheet context for 15 minutes (max 200 entries) so the usual base → analysis pair only fetches Codeforces data and builds evidence once. The metadata caches keep `problemset.problems` (a large payload) and `user.rating` from being refetched within their TTLs.

The Codeforces submission request asks for `count=1000000000`, so the response can be large for very active users. The evidence engine caps each logistic fit at `SKILL_MAX_STATES_PER_FIT` states (4000 by default).

### Rate limiting

The global limit is 5 requests per minute per IP. One sheet generation uses two requests (base sheet + analysis), so under normal use a user can generate two complete sheets per minute before the next request is limited.

### Privacy

- Only public Codeforces data is read: handles, ratings, avatars, submissions, verdicts, and tags.
- No Codeforces password, cookie, or private data is requested.
- The computed evidence pack and the user/tutor handles are sent to Groq (primary) and, if the primary call fails, Google Gemini (fallback) for analysis.
- The application does not save per-user reports to MongoDB. It only increments aggregate usage counters.
- Server logs may contain AI responses and error details.
- The app has no authentication, so anyone who can reach the API can use it (subject to rate limiting).

---

## 12. Known limitations

### Product limitations

- **Codeforces only.** The repository contains an empty `topicWiseLC.js` placeholder, but there is no working LeetCode integration.
- **No saved reports.** Results live only in React context. Refreshing the page loses the analysis and redirects to the form.
- **No accounts or history.** There is no login, saved sheets, or progress tracking over time.
- **Rated problems only.** Unrated problems are ignored.
- **Five verdicts in the legacy counters.** The fixed rating/topic counters use five verdicts. The evidence engine records the full verdict mix, but other Codeforces verdicts (for example `SKIPPED`, `PARTIAL`, `HACKED`, or `IDLENESS_LIMIT_EXCEEDED`) are not used as first-class skill signals.
- **Fixed topic vocabulary.** Only the 20 hard-coded tags are recognised.
- **Rating analysis is focused on 800–3500.** Problems outside that range may appear but are outside the written rating analysis.
- **AI can be inaccurate.** The narrative is generated from statistics and may overstate or misread patterns.
- **Tutor-dependent output.** The quality of the practice sheet depends heavily on choosing a suitable tutor. A tutor with a very different history may produce a strange list.
- **Acceptance ratio is tutor-specific.** It is not the global Codeforces acceptance rate.
- **Progress numbers are approximate.** A problem the tutor attempted but never solved can appear in the sheet at `0%`, and the `total` counter is a best-effort coverage estimate rather than an exact audit.
- **Ratings above 3500 are not analysed.** Such problems can still appear in a bucket, but there is no written rating analysis for them.
- **Top-user list is a static snapshot.** It is hard-coded and will become outdated.

### Engineering limitations

- **Limited automated tests.** `backend/test/aiAnalysis.test.js` covers JSON extraction, aggregation, normalisation, and provider failover; `backend/test/analysisEngine.test.js` covers problem outcomes, the logistic fit, the evidence contract, and evidence-grounded prompts. There are no route-level, frontend, or end-to-end tests.
- **No CI/CD workflow.** There is no GitHub Actions or equivalent configuration.
- **Frontend lint is not clean.** `npm run lint` currently reports errors.
- **No backend linting or formatting configuration.**
- **No TypeScript or runtime schema validation.**
- **No full response cache.** `problemset.problems` and `user.rating` are cached in memory, but submission histories and AI output are not cached.
- **Limited error handling.** Some network or AI parse failures can surface as generic server errors.
- **No request validation** for Codeforces handle format.
- **No pagination** for very long problem lists.
- **No Docker or infrastructure-as-code setup.**
- **Some dead or placeholder code**, including the empty `topicWiseLC.js` route.

---

## 13. Roadmap

Potential next steps, roughly in priority order:

1. Expand the test suite to cover the statistics engine and API routes.
2. Add GitHub Actions for lint, build, and tests.
3. Add request validation and consistent error responses.
4. Add caching for Codeforces and AI provider responses.
5. Persist reports and support shareable report links.
6. Add loading skeletons and a proper error boundary.
7. Extract shared constants (`topicArray`, verdict list, rating bounds) into one module.
8. Replace the hard-coded top-user snapshot with a live Codeforces leaderboard fetch.
9. Add LeetCode support if the product direction requires it.
10. Add rate-limit exemptions or stricter limits only on expensive analysis routes.

---

## 14. FAQ

### Do I need a Codeforces account?

You need a public Codeforces handle with a submission history. There is no Codeforces login.

### Do I need to know the tutor personally?

No. The "friend" is simply a benchmark handle. It could be a mentor, a friend, or a well-known competitive programmer.

### Why do I need two handles?

The user handle is analysed for weaknesses. The tutor handle supplies the practice curriculum: problems in the tutor's history that the user has not solved.

### Is my code analysed?

No. CodeForge does not read source code. It reads public submission metadata: verdict, passed test count, problem rating, tags, submission ID, timestamp, test set, time, memory, language, and contest-vs-practice participant type.

### How is the "best" problem chosen?

The evidence engine ranks tutor-solved problems that you have not solved. The score combines:

- Predicted solve probability, with the highest weight on the 40–70% target band.
- The topic gap in your profile.
- Whether you previously attempted the problem without solving it.
- Whether you were close (system-test near miss).
- How much the tutor struggled with it.
- Global solve count and topic/rating diversity.

The per-rating and per-topic sheets place the highest-ranked recommendations first. The full ranked list is also returned as `recommendedProblems`, while the analytics panel shows the top ranked picks with predicted solve probabilities and reasons.

### Why is a problem showing `NA` for the solution?

The tutor has no accepted submission for that problem in the fetched history, or the acceptance rate is `0%`. The UI treats `0%` as unavailable.

### Why do I see different results on refresh?

You should not, if the backend data has not changed. However, a page refresh clears the in-memory React context, so you are sent back to the form and must submit again.

### Why do I get a 429 error?

The backend allows 5 requests per minute per IP across all routes.

### Can I use it on my phone?

The layout is responsive: the navbar collapses into a hamburger menu, and the dashboard reflows for narrow screens.

### Is the AI analysis saved?

No. Only aggregate counters (`epsilon_count`, `delta_count`) are stored in MongoDB.

---

## 15. Credits and licence

- **Codeforces** for the public API and problem data.
- **Groq** and **Google Gemini** for the natural-language analysis.
- **React, Vite, Express, MongoDB, and the open-source ecosystem** for the underlying stack.
- **Author/contact:** the navbar links to the author's LinkedIn profile.

No licence file is currently included in the repository. Unless a licence is added, the code should be treated as all rights reserved.

CodeForge is an independent project and is not affiliated with or endorsed by Codeforces.
