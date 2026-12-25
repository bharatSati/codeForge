# CodeForge

**CodeForge is a Codeforces practice-sheet generator and coaching dashboard.** It compares your Codeforces submission history with a stronger friend/tutor, finds problems in their history that you have not solved, groups those problems by rating or topic, and uses an AI provider chain (Groq first, Gemini fallback) to turn your failure patterns into a personalised improvement report.

> **Status:** early-stage personal project. The core flow works and the frontend builds, but the project does not yet have CI, authentication, or user accounts with saved report history. Generated AI analyses are cached temporarily in MongoDB by data fingerprint (see [Caching and optimization](#59-caching-and-optimization)). See [Known limitations](#12-known-limitations).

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
5. Returns the practice sheet, deterministic analytics, and ranked recommendations immediately so the dashboard opens without waiting for AI.
6. In the background, sends the computed evidence pack to an **AI provider chain** (**Groq** first, **Gemini** as fallback), which writes an overall assessment and a per-rating or per-topic analysis. The final AI result is cached by a deterministic fingerprint of the Codeforces data, prompt version, and model configuration, so repeated views do not call the LLM again. The dashboard shows a loading state only for the AI prose while this runs, an error with retry if it fails, and the finished advice when it succeeds.
7. Shows the result as a wide, theme-aware dashboard with a rating/topic selector, progress indicator, written advice, a sortable clustered problem grid, and a top-users side rail.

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
- A single-screen (`100svh`) hero: the small eyebrow `Competitive programming practice sheets`, the tagline explaining that EPSILON is rating-wise and DELTA is topic-wise, a primary **Build your practice sheet** action (opens the details form in EPSILON mode), and a secondary **Try Delta — by topic** action (opens it in DELTA mode).
- A compact facts line (`No login required`, `Public Codeforces data`, `AI analysis is advisory`).
- A soft top-center red glow that drifts very slowly (36s alternate loop, stopped under reduced motion) and a subtle lower-right ambient glow. The top glow is masked to fade in below the fixed navbar, so the translucent glass bar sits over a clean, even backdrop.
- Nothing below the hero and no footer on the landing page: it stays exactly one viewport tall.
- Plain navigation links: **Epsilon**, **Delta**, and **Contact** (LinkedIn, opening in a new tab with a small external arrow). The active route gets brighter text and a red underline; hovering or keyboard-focusing a link sweeps the same short red underline in from the left. The underline is drawn with `::after` rather than a filled pill.
- A sun/moon switch on the right toggles the whole app between dark and light themes.
- On mobile, the links collapse into a hamburger menu; the theme switch stays visible.

The navigation bar is shared by every page. It uses a translucent blurred surface with a hairline border and a soft shadow, so page content scrolls underneath it without a hard seam. Hovering or keyboard-focusing **Epsilon** shows a small `Rating-wise sheet` tooltip beneath the link, and **Delta** shows `Topic-wise sheet`; both links also carry matching accessible labels.

The theme switch persists the choice in `localStorage` under `codeforge-theme`. On a first visit the app opens in its dark CodeForge palette; choosing light is remembered across reloads. An inline script in `frontend/index.html` applies the stored `data-theme` and `color-scheme` before React mounts, avoiding a flash of the wrong theme. Switching themes crossfades the page over `300ms` with the View Transitions API (child transitions are paused during the snapshot change); browsers without View Transitions use a `300ms` colour-transition fallback. With `prefers-reduced-motion: reduce`, the theme applies immediately and all of these animations are disabled.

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
- If `flag` is omitted, or not exactly `true`, the form defaults to DELTA (`topicWiseCF`).

On submit:

1. Both fields are validated as non-empty; an empty field shows a deduplicated toast (`name cannot be empty`).
2. A submit lock and disabled button prevent duplicate requests. While loading, the button reads `Generating practice sheet...`, the form exposes `aria-busy="true"`, and a polite live status announces that the sheet is being generated.
3. The browser URL-encodes both handles and calls the backend (`GET /ratedQuestions/:user/:tutor` for EPSILON or `GET /topicWiseCF/:user/:tutor` for DELTA).
4. On success, the response is stored in the matching React context, a `Sheet Generated Successfully` toast is shown, and the user is redirected to `/epsilon` or `/delta`.
5. On failure, a toast shows the backend's `message` when available, or falls back to `Server Error`; the form re-enables so the user can try again.

All toasts share one CodeForge card style (theme surface, hairline border, red icon/progress bar, close button) across success/error and light/dark, positioned top-right with a 3-second auto-dismiss (12px container padding on phones). Repeated triggers are deduplicated with `toastId` values and the submit lock, so dev StrictMode effects or rapid double submits never stack duplicate notifications.

### 3.3 Analysis sheet (`/epsilon` or `/delta`)

The sheet is a wide dashboard on the active theme canvas that uses the full viewport width with generous gutters. It opens with a two-column profile header, followed by a sticky control bar for the selector and progress, then a main report panel (analysis + problem grid) beside a top-users side rail. Hierarchy comes from clean borderless surfaces, strong text contrast, consistent spacing, and tight typography. Secondary and meta text tokens are deliberately raised in both themes (`--text-3`/`--text-4` in `index.css`) and small labels use heavier weights and slightly larger sizes so no annotation, metadata, footer, or control hint falls below comfortable legibility. A single brand-red token (`#ff4500`, the same red used by the navbar wordmark) is threaded through the accent dots, selected state, progress, and hover states, while staying an accent rather than a dominant colour. Both themes share one set of CSS custom properties in `index.css`, so switching the `data-theme` attribute re-skins the whole app without duplicating component styles.

#### Profile header

On wide screens this is a two-column band: identity on the left, overall assessment on the right. It stacks on smaller screens.

- A squircle Codeforces avatar with a subtle red-to-neutral gradient ring, linked to the user's Codeforces profile with a small arrow badge and lift-on-hover/focus feedback. If the image cannot be loaded, the tile shows a monogram fallback (the handle's first initial).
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

Ratings render as equal-width segments inside one rounded track. Topics wrap as chips inside the same track. On narrow screens the track scrolls horizontally with a soft edge fade. The selected button is highlighted by a single solid brand-red pill with white text and a soft red glow. Instead of snapping between buttons, that pill is a measured sliding indicator that glides to the newly selected rating or topic (transform, width, and height transition over `0.42s` with an ease-out curve); text color fades in sync, button widths stay stable, and the motion is disabled under reduced motion. The first selected value is `800` for EPSILON and `Implementation` for DELTA.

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

The sheet opens as soon as the practice-sheet request finishes. The base sheet response already includes the deterministic `analytics` panel and `recommendedProblems`, so the performance profile renders immediately and never waits on an AI provider.

- If the backend has a cached AI analysis for the current data fingerprint, the base response includes it directly (`analysisPending: false`) and the dashboard shows the overview and advice immediately with no second request.
- On a cache miss, the profile Overview (`Card1`) and Analysis box (`AdviceBox`) show compact skeleton lines with polite loading text (`Generating for this selection…`, plus a visually hidden live message) while the frontend requests the companion `/analysis` endpoint. The **Performance profile** panel stays fully visible because its `analytics` arrive with the base sheet response and never wait on AI.
- If every configured AI provider fails, the overview and analysis show a clear failure reason (for example a rate limit, timeout, invalid provider response, rejected API key, or missing provider key) and a single **Try again** button in the Analysis section; the analytics panel and practice problem grid remain usable.
- When the analysis succeeds, the overview and advice update in place. The result is cached for future visits. The Analysis footer credits the exact model that generated the response (for example `openai/gpt-oss-120b` or `gemini-3.8-flash`) from the computed evidence, falling back to the default model for the reported provider if an older response omits `aiModel`, and to generic “Generated by AI” text when neither is available.

The AI's cross-metric interpretation appears in the Analysis section under **What the pattern says** as 2–3 short insights in an editorial side-label layout, matching the selected-analysis column rather than a separate card. It is stored in `parsed[2]`; the per-selection analysis is stored in `parsed[1]` as a fixed-order array (28 rating bands or 20 topics) and selected by the current rating/topic index. Changes are announced politely to assistive technology.

The **Performance profile** panel ends with **Next up**, the top three ranked recommendations rendered as a flat editorial list rather than mini-dashboard cards: each row has the problem name, rating and topic, a plain-English reason, and the predicted solve chance, separated by hairlines and linked directly to Codeforces. The rows have no background panels, decorative rank badges, uppercase micro-labels, or progress bars; hover and keyboard focus use the brand-red accent and a visible focus outline.

#### Problem grid

Problems are clustered into a responsive card grid — up to three columns on wide screens, then two, then one on mobile. Each card shows:

- A two-digit index badge.
- A direct link to the Codeforces problem.
- The **tutor's** success rate on that problem.
- A `Solution` link to the tutor's Codeforces submission, or `—` when no solution is available. Hovering a card or its `Solution` link uses neutral border/surface emphasis rather than turning the link red; the red accent stays reserved for keyboard focus and link titles.

Important: the acceptance ratio is **not** the global Codeforces acceptance rate. It is calculated from the tutor's own attempts:

```text
tutor correct attempts / (tutor correct attempts + tutor incorrect attempts) × 100
```

This gives an idea of how difficult the problem was for the tutor, not for the whole community.

#### Sorting problems

The Practice problems header includes a compact sort menu. Selecting **Random order** also reveals a shuffle button beside it that rerolls the order. All sorting is client-side and non-destructive, so it only reorders the current rating/topic bucket; the backend data is not refetched or modified.

| Sort option | Ordering |
|---|---|
| **Recommended** (default) | Preserves the backend's recommendation order. For each rating/topic bucket, the engine's top recommended problems appear first in score order, followed by the remaining problems in their original order. |
| **Newest first** | `contestId` descending, using the Codeforces contest number as a chronological proxy; ties fall back to problem index and original order. |
| **Oldest first** | `contestId` ascending with the same tie-breaking. |
| **Tutor acceptance: high to low** | Parsed `acceptanceRate` descending; problems without a numeric acceptance rate sort last. |
| **Tutor acceptance: low to high** | Parsed `acceptanceRate` ascending; missing values sort last. |
| **Random order** | Deterministic seeded Fisher–Yates shuffle using a seed kept in React state, so re-renders do not reshuffle unexpectedly. Selecting Random increments the seed, and the shuffle button rerolls the order. |

The chosen sort mode persists while switching rating/topic selections. If report generation fails, **Recommended** is disabled and the list falls back to **Newest first**; after a successful retry Recommended becomes available again (and is reselected if the user has not chosen another sort). Problem cards are keyed by `contestId` + index (when available), allowing the list to reorder cleanly and replay card entry animations when the selection or sort changes.

#### Top users

CodeForge shows 10 randomly selected profiles from a hard-coded snapshot of strong Codeforces users in a compact, sticky side rail on wide screens. When the layout collapses, the rail becomes a two-column list below the report, then a single column on mobile.

Each row shows:

- Avatar
- Handle
- Rank
- Small **EPSILON** and **DELTA** actions

Clicking one of those buttons opens the details form with the friend handle pre-filled. The user still has to enter their own handle.

#### Sheet footer

Both generated sheet pages (`/epsilon` and `/delta`) end with a compact footer aligned to the sheet's content width. It pairs the CodeForge wordmark and a one-line description with three link groups — Practice (Epsilon, Delta), Resources (How analysis works, GitHub), and Connect (LinkedIn). A meta row below carries the copyright, a Codeforces non-affiliation and advisory disclaimer, and a **Back to top** link. External links open in a new tab. **How analysis works** points to this README's [`#5-how-the-analysis-works`](https://github.com/bharatSati/codeForge/blob/master/README.md#5-how-the-analysis-works) anchor on GitHub. The landing and details pages intentionally have no footer; only generated sheets render `SiteFooter`.

### 3.4 Accessibility

The interface is built with keyboard and assistive-technology users in mind:

- **Semantic landmarks and headings.** Pages use `header`, `nav`, `main`, `section`, and a single page-level `h1`, with visible or visually hidden headings for each major area.
- **Real links and buttons.** Navigation uses React Router links, form submission uses a real `<button type="submit">`, rating/topic selectors use buttons with `aria-pressed`, and top-user actions are links. No clickable `<div>` elements are used for interaction.
- **Labelled form controls.** Both Codeforces handle inputs have associated `<label>` elements, stable `id`s, `aria-required`, autocomplete disabled, and a proper form submit flow that works with the Enter key.
- **Keyboard support.** The mobile menu button exposes `aria-expanded` and `aria-controls`; the mobile menu is removed from the accessibility tree when closed and closes on Escape; all controls are reachable with Tab and usable with Enter/Space.
- **Accessible sort menu.** The Practice problems sort trigger exposes `aria-haspopup="menu"`, `aria-expanded`, `aria-controls`, and an `aria-label` naming the current sort. The popup uses `role="menu"`, options use `role="menuitemradio"` with `aria-checked`, ArrowUp/ArrowDown cycle enabled options, Home/End jump to the first/last enabled option, Escape closes the menu and restores focus to the trigger, Tab closes it, and an outside pointer press dismisses it. When report generation fails, **Recommended** is disabled and labelled `Unavailable`; the list falls back to **Newest first** until a successful retry.
- **Theme switch.** The light/dark control is a real button with `role="switch"` and `aria-checked`, so assistive technology announces whether dark mode is on; it is keyboard operable and persists the preference.
- **Visible focus.** High-contrast focus states are applied to links and buttons via `:focus-visible`; the form inputs use a clean red accent underline and a red label state instead of a boxed outline.
- **Skip link.** A "Skip to main content" link appears on keyboard focus and targets the current page's `<main id="main-content">`.
- **Progress and advice announcements.** Progress uses `role="status"`, loading uses an `aria-live` status message, and advice changes are announced politely.
- **Problem-list semantics.** The problem grid exposes list and item roles so screen readers can understand its structure.
- **Reduced motion.** With `prefers-reduced-motion: reduce`, smooth scrolling and CSS transitions/animations are virtually disabled, the landing glow stops drifting, the selector's sliding indicator snaps between buttons instead of gliding, and theme switching applies immediately rather than crossfading.
- **Image alternatives.** The profile avatar is a labelled link to the user's Codeforces profile (with an empty `alt` so assistive technology announces the link label once); decorative top-user avatars use an empty `alt`.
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
    BE->>BE: Build profiles, analytics, recommendations, data fingerprint
    BE->>BE: Cache prepared evidence context (short TTL)
    BE->>DB: Lookup analysis_results by deterministic cache key
    alt Analysis cache hit
        DB-->>BE: Parsed AI analysis
        BE-->>FE: Sheet + analytics + recommendations + cached analysis
        FE-->>U: Open dashboard complete immediately
    else Analysis cache miss
        BE-->>FE: Sheet + analytics + recommendations (analysisPending: true)
        FE-->>U: Open dashboard; analytics visible; advice loading
        FE->>BE: GET .../analysis
        BE->>BE: Re-check cache and join single-flight request if one is running
        BE->>AI: Prompt with computed evidence pack
        AI-->>BE: Two-part JSON analysis
        Note over AI: Groq is tried first;<br/>Gemini is the fallback.<br/>No fabricated analysis.
        BE->>DB: Upsert analysis_results (TTL) + increment usage counter
        BE-->>FE: Analysis
        FE-->>U: Replace loading overview/advice with results
    end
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
9. **Return the sheet and deterministic analytics immediately.** The base endpoint computes the evidence, analytics, recommendations, and a data fingerprint from the fetched Codeforces data. It caches the prepared evidence context server-side for 15 minutes and returns the practice data, `sheetId`, `analytics`, `recommendedProblems`, and — if available — a cached AI analysis. On a cache hit it sets `analysisPending: false` and embeds the cached `analysis`; on a miss it sets `analysisPending: true`. The frontend stores the response in context and opens the dashboard right away with analytics already visible.
10. **Generate the narrative on a cache miss.** Only when `analysisPending` is `true` does the sheet page request the companion `/analysis` endpoint. The backend checks the deterministic analysis cache again, deduplicates concurrent identical generations with a server-side single-flight map, and sends the evidence pack to Groq first. If Groq is not configured, errors, or returns invalid JSON, the same prompt is sent to Gemini. If every configured provider fails, the analysis endpoint returns an AI-unavailable error with a short, safe explanation of the provider failure instead of fabricated or stale analysis, and the page shows that reason with one retry action.
11. **Cache the successful analysis and count it.** The normalised result is upserted into the MongoDB `analysis_results` TTL collection with a 24-hour default expiry, and the usage counter (`epsilon_count` or `delta_count`) is incremented once per provider generation. Cache hits do not increment the counter and do not call the provider.
12. **Render analysis.** When the analysis response arrives, the overview and advice update in place. The analytics panel and practice problem grid were already usable while it loaded.
13. **Interact.** The user switches rating/topic buttons; the advice and problem grid update instantly from the already-loaded data.
14. **Revisit the same data.** If both users' Codeforces data has not changed, the next base sheet request finds the cached analysis and returns it with the sheet, so the LLM is not called at all.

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

The required profile request (`user.info`) and submission histories (`user.status`) fail the request if Codeforces errors: a `user.info` API error response returns `type: 2` with the Codeforces comment, a network failure returns `type: 3` with `Server Error`, and any failure in the parallel `user.status` fetch returns a `400` error message. The metadata calls are fail-soft: if `user.rating` or `problemset.problems` fails, the backend logs a warning and reuses that user's cached rating history or the stale problemset snapshot (or falls back to an empty list / `null` metadata), so the sheet can still be generated with whatever metadata is available.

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

These counters are computed on every sheet request, but they are only used as fallback prompt input: on the normal path the AI prompt is built from the compact **computed evidence pack** (section 5.8), and the route switches to the legacy aggregate prompt only if the evidence engine throws unexpectedly.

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
- **Topic profile** — 20 topics with the same counts plus a per-topic ability fit and a `weaknessScore` (overall ability minus topic ability). Topic ability is fitted only when at least 4 problems in that topic were attempted (with the overall scale fixed and a prior around overall ability); otherwise `ability` and `weaknessScore` are `null` and confidence is `none`, so a tiny sample cannot invent a weakness.
- **Failure modes** — verdict mix, pretest vs system-test failures, and passed-test distribution.
- **Momentum** — recency, activity, solve velocity, gaps, and recent-form delta.
- **Rating history** — current/peak rating, recent deltas, volatility, trend, and recent contests.
- **Tutor comparison** — coverage, new problems, previously failed problems, never-attempted problems, rating/topic gaps, and a ranked list of recommended next problems with a predicted solve probability and a reason.

The recommended problems are returned as `recommendedProblems` on **both** the base sheet response and the companion analysis response, and the per-rating and per-topic problem buckets are ordered so the highest-ranked recommendations appear first. A compact UI-ready summary is returned as `analytics` on the base sheet response (and repeated on the analysis response for compatibility) and rendered immediately in the frontend analytics panel: ability and confidence, solve-probability curve, comfort/stretch/danger zones, recent form, contest-vs-practice gap, failure mix, topic signals, momentum, tutor coverage, rating history, and ranked recommendations. The prepared context is cached briefly in memory by `backend/services/analysisCache.js` so the base sheet endpoint can respond without waiting for AI and the analysis endpoint does not repeat Codeforces processing on the normal path.

#### 5.8.1 Performance profile metrics explained

The top of the Performance profile panel shows five metric cards. Four are fitted estimates from the 1PL skill model and one is the official current Codeforces rating; none is a predicted contest rating. The card hints and the **What the pattern says** insights exist so readers do not have to interpret the numbers alone.

| Card | What it means | How it is computed |
|---|---|---|
| **Estimated level** | The fitted point on the Codeforces problem-rating scale where the model predicts roughly a 50% chance of eventually solving a rated problem. It is the player's problem-solving ability estimate, not a predicted contest rating or an official Codeforces value. Its hint shows both the error margin and the signed gap versus current rating (`± N uncertainty · +N vs current rating`). | 1PL logistic likelihood over every rated problem the player attempted, where a success means eventually accepted (`outcome = 1`). Recency-weighted with a 180-day half-life by default (`SKILL_RECENCY_HALF_LIFE_DAYS`), at most 4,000 problem states (`SKILL_MAX_STATES_PER_FIT`), a 2% lapse term (`SKILL_SOLVE_LAPSE`), and a weak prior around the player's current rating. |
| **Current rating** | The official Codeforces current rating; the hint shows the peak rating (`Peak N`). Peak equals current when the player is at their all-time high. | Direct profile fields (`rating`, `maxRating`). |
| **Recent form** | Whether recent attempts look stronger or weaker than the player's long-run history. Positive means recent performance is above the career baseline; the value is in rating points and is usually much smaller than the level itself. | `recently-weighted ability − uniformly weighted ability` (`formDelta`). Both fits use the same accepted-problem outcomes and fixed scale; only the weighting changes. |
| **Contest gap** | How the player performs on problems attempted in live contests compared with practice attempts. The hint shows both fitted levels (`Contest X · practice Y`); a negative gap means contest execution is below practice level. If either group has fewer than 10 problems, the model reports that side as too small instead of inventing a comparison. | `contest ability − practice ability` (`contestVsPracticeDelta`). Contest outcomes count a problem as solved if any submission to it in a contest was accepted; practice outcomes use non-contest attempts. Each is fitted separately with the overall scale fixed and a prior around overall ability. |
| **First-try level** | The ability estimate when only first-submission solves count. Comparing it with **Estimated level** shows how much the player's eventual-solve level depends on retrying and debugging; the hint reads `Estimated level before retries`. | Same model and recency weighting, but the success indicator is `firstTryOutcome` (`1` only when the first submission to a problem was accepted). Any retry counts as a failure even if the problem was solved later. |

The **± uncertainty** value in the Estimated level hint is the standard error around the estimated level: the approximate error margin for that estimate (about a 68% interval, not a 95% interval). It is derived from the model's Fisher information for the fitted slope plus the prior precision: `1 / sqrt(information + 1 / priorSd²)`. Confidence labels use effective sample size and this standard error (`high` ≥ 40 and SE ≤ 80; `medium` ≥ 15 and SE ≤ 160; otherwise `low`); lower confidence or a large margin means treat the estimate as noisy. The **+N vs current rating** part is how far the estimated level sits above or below the official current rating (`estimated level − current rating`, `gapToCurrentRating`). A positive number is a readiness signal: the player's problem-solving evidence looks stronger than their rating. It is **not** a predicted rating gain.

When the skill model is unavailable (`skill.available: false`, for example too few rated problem attempts), the same five-card row is replaced with factual fallback cards instead of estimates: **Submissions** (`dataQuality.submissions`, hint `<N> unique problems`), **Solved** (`solvedProblems`, hint `<N> attempted without AC`), **Contest** (`attemptedInContest`), **Practice** (`attemptedInPractice`), and **Tutor coverage** (`tutor.coverage`, hint `<common> of <tutor-solved> tutor problems also solved`, or `No tutor problems to compare with`).

Two cautions apply to all of these cards: the model only sees problem ratings, verdicts, attempts, timestamps, and contest/practice flags, so it cannot tell whether an editorial or hint was used; and a practice estimate can look high if the player sticks to familiar topics. The cards are diagnostic signals, not ground truth.

##### What the pattern says

The Analysis section adds an AI-written **What the pattern says** block above the selected rating/topic analysis. It renders 2–3 plain-English insights as short paragraphs beside a left label, using the same editorial two-column rhythm as the selection analysis below (no bullets or separate card). Each insight connects at least two metrics and explains the implication instead of repeating one number. Typical combinations are:

- estimated level versus current rating (practice ability far above contest rating);
- eventual-solve level versus first-try level (how much the level depends on retries);
- contest ability versus practice ability (contest execution gap);
- recent form versus career baseline;
- strongest or weakest topic/band signals where confidence is adequate.

The block is generated from the same computed evidence pack as the rest of the report; it is never hardcoded in the frontend. If the skill model is unavailable or confidence is low, the prompt requires the AI to say the sample is noisy instead of overclaiming. The backend requires a substantive 2–3 insight pattern summary in the response (prompt version `epsilon-prompt-v2` / `delta-prompt-v2`) and treats a missing or trivially short summary as an invalid provider response, so provider fallback applies. The finished insights are stored in `parsed[2]` alongside the overall assessment (`parsed[0]`) and per-selection items (`parsed[1]`), and the frontend hides the block until the analysis is ready.

### 5.9 Caching and optimization

The guiding rule is: **generate sheets on demand, cache expensive AI analysis persistently.**

| Layer | What is cached | Where | TTL / invalidation |
|---|---|---|---|
| Codeforces metadata | `user.rating` history | In-memory (`codeforcesData.js`) | 10 minutes (`RATING_CACHE_TTL_MS`) |
| Codeforces metadata | `problemset.problems` + solve counts | In-memory (`codeforcesData.js`) | 6 hours (`PROBLEMSET_CACHE_TTL_MS`) |
| Prepared sheet context | Computed evidence, analytics, recommendations, fingerprint | In-memory (`analysisCache.js`) | 15 minutes, max 200 entries |
| Final AI analysis | Normalised `{ parsed, provider }` | L1 in-memory Map + L2 MongoDB TTL collection (`analysisResultCache.js`) | 24 hours default (`ANALYSIS_RESULT_TTL_MS`), max 500 L1 entries (`ANALYSIS_RESULT_MEMORY_ENTRIES`) |
| Practice sheet | **Not stored anywhere** | Regenerated on demand from live Codeforces data | Always fresh |

#### What is and is not persisted

- **Practice sheets are never stored in MongoDB.** They are deterministic and cheap, so each base request regenerates the sheet, analytics, and recommendations from the fetched Codeforces data.
- **Only the final successful AI analysis is persisted.** The LLM output (`parsed`: overall assessment, 28 rating or 20 topic items, and the 2–3 pattern bullets, plus `provider`) is stored in MongoDB collection `analysis_results`; raw submissions, evidence packs, analytics, and the sheet are not persisted.
- MongoDB creates a TTL index on `expiresAt` (`expireAfterSeconds: 0`), so expired entries are removed automatically. The backend also checks `expiresAt` on read, so an entry is never served after its TTL even if MongoDB's background TTL monitor has not deleted it yet.

#### Deterministic cache key and data fingerprint

The cache key is a SHA-256 hex digest of:

```text
mode + user + tutor + dataFingerprint + promptVersion + engineVersion + modelSignature
```

- `mode` is `epsilon` or `delta`; handles are lowercased.
- `dataFingerprint` is a SHA-256 hash of the inputs that can change the analysis:
  - user profile fields (`user`, rating, max rating, rank, max rank, country, organisation)
  - each user's submission count, latest submission ID, and latest submission timestamp
  - contest rating history length, latest contest ID, timestamp, and new rating
  - total problems in the problemset snapshot
- The fingerprint deliberately **excludes wall-clock timestamps** such as `evidence.generatedAt` and "days since activity" derived from `Date.now()`. Unchanged Codeforces history therefore keeps the same key, while a new submission, rating change, profile change, or problemset refresh that changes the problem count produces a new key.
- `promptVersion` is exported by each prompt module (`epsilon-prompt-v2` / `delta-prompt-v2`). Bump it whenever the prompt or output contract changes.
- `engineVersion` is the evidence engine version (`skill-v1`) from the evidence payload.
- `modelSignature` includes the configured provider order, model IDs, and Groq reasoning effort (`getAnalysisConfigSignature()`), so changing `GROQ_MODEL`, `GEMINI_MODEL`, `AI_PROVIDER_ORDER`, or `GROQ_REASONING_EFFORT` invalidates cached results automatically.

The readable components are hashed into a fixed 64-character hex key, so arbitrary handle characters can never create unsafe MongoDB keys. The original metadata is stored alongside the document for debugging.

Stored document shape:

```js
{
  _id: "<sha256 cache key>",
  mode: "epsilon",
  user: "alice",
  tutor: "bob",
  dataFingerprint: "<32-char sha256 prefix>",
  promptVersion: "epsilon-prompt-v2",
  engineVersion: "skill-v1",
  modelSignature: "groq:openai/gpt-oss-120b:low|gemini:gemini-3.8-flash",
  parsed: [/* overall string, 28 or 20 item objects, 2-3 pattern bullets */],
  provider: "groq",
  model: "openai/gpt-oss-120b",
  updatedAt: Date,
  expiresAt: Date
}
```

#### Cache-aware base response

1. The base sheet endpoint computes the sheet, analytics, recommendations, and data fingerprint.
2. It builds the deterministic key and checks the two-level analysis cache (L1 memory, then MongoDB L2).
3. **Hit:** the base response includes `analysis: { parsed, aiProvider, aiModel, cached: true }` and `analysisPending: false`. The frontend renders the complete dashboard immediately and does not call `/analysis`.
4. **Miss:** the base response returns `analytics` and `recommendedProblems` immediately with `analysisPending: true` and `analysis: null`. The frontend renders analytics right away and calls `/analysis` for the prose.

#### Server-side single-flight deduplication

`getOrGenerateAnalysis()` wraps generation in a keyed in-flight map (`createSingleFlight()`). If two tabs, a double-click, or React StrictMode trigger the same analysis key at the same time:

- only the first request calls Groq/Gemini;
- all concurrent requests await the same promise and receive the same result;
- failed tasks are removed from the in-flight map and are never cached, so a later retry can run;
- successful results are written to both L1 and L2 after generation.

The frontend also keeps a module-level `analysisRequests` map keyed by analysis endpoint + `sheetId` to prevent duplicate browser requests while a sheet is open. A failed browser request is removed from that map, and the sheet page's **Try again** increments an attempt token: the retry issues a fresh request, and any late response from an older attempt is ignored because its token no longer matches the current one.

#### Failure and fallback behaviour

- A provider failure is **never cached** and never overwrites an existing successful cache entry.
- If a matching valid cache entry already exists, it is returned before any provider is called, so a later provider outage does not break a cached sheet.
- When there is no valid entry for the current fingerprint and every configured provider fails, the endpoint returns the normal AI-unavailable error (`502`/`503`) instead of fabricated or stale analysis. Analytics remain visible because they were already delivered with the base sheet.
- Cache storage is best-effort: if MongoDB is disconnected or a cache read/write fails, the error is logged and the request continues using L1 memory (or treats it as a cache miss). The cache layer never fails a user request.
- MongoDB is shared across backend instances, so multiple instances share L2. For very high multi-instance traffic, Redis can replace the L2 adapter without changing routes or cache keys.

### 5.10 AI-generated analysis

The backend uses a small provider chain implemented in `backend/services/aiAnalysis.js`:

```text
Priority 1: Groq (openai/gpt-oss-120b by default)
Priority 2: Gemini (gemini-3.8-flash by default)
```

The order is configurable with `AI_PROVIDER_ORDER`, and each model can be overridden with `GROQ_MODEL` and `GEMINI_MODEL`. If your provider account does not expose a configured model ID, set the matching model variable to one that is available on your account. The chain only includes providers whose API key is configured (Groq via `GROQ_API_KEY`; Gemini via `GEMINI_API_KEY` or legacy `AI_API_KEY`); unconfigured providers are skipped, and if none are configured the request fails immediately with `AI_NOT_CONFIGURED` (`503`) instead of calling anything.

The AI receives the **computed evidence pack**, not raw source code and not the full submission list. If the evidence engine fails unexpectedly, the route logs the error and falls back to the legacy aggregate prompt built from the section 5.3–5.5 counters. On the normal path the prompt includes:

- Player identity, current rating, peak rating, and rank.
- The 1PL ability estimates, confidence, standard errors, and comfort/stretch/danger zones.
- The full rating profile or topic profile with real solve/failure counts.
- Failure modes, momentum, rating-history statistics, and the tutor gap.
- A short list of recommended problems with predicted solve probability.
- Explicit instructions to separate early-idea failures from late-stage and contest-pressure failures, to respect confidence, and to label bands or topics with no attempts as insufficient data.
- Strict output-format and word-count instructions.

The pack is flattened for Groq's on-demand 8,000-token-per-minute limit: scalar evidence is compact JSON, and the rating/topic profiles are sent as CSV tables with short headers rather than pretty-printed nested objects. A full prompt is roughly 3.5k tokens, leaving room for a complete 28-band or 20-topic answer.

The prompt asks for **one JSON object**:

```json
{
  "overall": "Overall assessment...",
  "patterns": [
    "A cross-metric pattern bullet connecting at least two computed signals..."
  ],
  "items": [
    { "rating": 800, "analysis": "Per-rating analysis..." }
  ]
}
```

For DELTA, each item uses a `topic` key instead of `rating`. The service strips Markdown code fences, extracts the first complete JSON value, parses it, and normalises the result into the frontend contract:

```text
[0] Overall assessment (string)
[1] Per-rating or per-topic analysis (array of objects, in fixed order)
[2] "What the pattern says" bullets (array of 2-3 strings)
```

The normalisers require a non-empty `overall` string, a non-empty `items` array (or rating/topic-keyed map), and 2–3 pattern bullets; a response missing `overall`, missing items, or missing the pattern summary is rejected as an invalid provider response. Matching items are mapped back into the fixed 28-rating or 20-topic order; missing or invalid items are filled with the factual absence/omitted-item notes described in section 5.11. Pattern normalisation accepts an array or newline-separated string, cleans whitespace, strips leading dash/bullet/number markers, keeps at most 3 bullets, rejects fewer than 2, and rejects any bullet shorter than 8 words (the prompt asks for one sentence of 18–35 words synthesising at least two metrics). Any rejection is treated like any other invalid provider output: the next configured provider is tried, both failing surfaces the normal error state, and no hardcoded pattern text is substituted.

Both providers are called with JSON output mode enabled (`response_format` for Groq, `responseMimeType` for Gemini) to reduce malformed responses. Groq requests use the GPT-OSS reasoning controls (`reasoning_effort: low` by default, reasoning hidden from the response) and a 4,096-token completion budget. Low is deliberate: on the on-demand 8k-token-per-minute tier, the completion budget is part of the TPM check, and `medium` reasoning can exhaust the completion budget on a full 28-band report before valid JSON is emitted (Groq returns `json_validate_failed`). Keeping the prompt near 3.5k tokens and reasoning low leaves room for the full report. If Groq still rejects the JSON, the provider layer retries once with `low` reasoning and without `response_format` before falling back to Gemini. Transient HTTP errors (`429`, `500`, `502`, `503`, `504`) and network failures also get one automatic retry; `429` responses honour Groq's `retry-after` window (up to 30 seconds) so a second analysis within the same rate-limit minute can still succeed, while other transient errors retry after one second. Timeouts and client errors do not retry. Each provider request times out after 30 seconds, and the frontend aborts the analysis request after 80 seconds so the UI always reaches an error state instead of loading forever. The route responses also include `aiProvider` (`"groq"` or `"gemini"`) and `aiModel` (the exact configured model ID) so the active provider and model are visible while debugging and in the Analysis footer.

### 5.11 Provider failover and data-absence notes

There is **no rule-based or hard-coded analysis fallback**. For each `/analysis` request:

1. The backend first checks the persistent analysis cache using the deterministic key for the current data fingerprint, prompt version, engine version, and model configuration. On a cache hit the cached result is returned immediately and no provider is called.
2. On a cache miss, the single-flight map ensures only one generation runs per key. The configured provider chain is tried in `AI_PROVIDER_ORDER` (default Groq, then Gemini), skipping any provider without an API key.
3. If Groq is missing, fails, times out, or returns invalid/unusable JSON, Gemini is tried with the same prompt.
4. If every configured provider fails, the analysis endpoint returns `type: 4` with HTTP `502`, or HTTP `503` when no provider key is configured. The response includes a `code` and a short user-facing `message` describing the failure (for example rate limit, timeout, invalid response, rejected API key, or missing configuration) without exposing raw provider bodies or credentials. Failed generations are not cached. The sheet page shows that reason with a single **Try again** action while the analytics panel and practice problem grid remain available.

The AI is required to cover every analysed rating (`800`–`3500`, 28 entries) or every topic (20 entries). After parsing, the backend maps the model's items back onto that fixed order. The normalisers reject responses with a missing overall assessment, missing item list, or missing/too-short pattern bullets before falling over to the next provider.

Two different notes cover missing text:

- If the evidence really has zero attempts for that band or topic, the item gets a neutral absence note:

```text
EPSILON: No rated attempts were recorded at this rating.
DELTA:   No rated attempts were recorded for this topic.
Both:    There is not enough data to analyse your performance here.
```

- If the model omits a band or topic that **does** have attempts, the item gets a clearly labelled factual note built from the computed row (attempts, solves, failures, first-try rate, near-miss rate, ability, dominant verdict). It never claims the data is absent.

The normaliser also checks answer length. Among evidence-backed items (those with `attempted > 0`), the check runs only when there are at least 4 such items; if more than half of those items are under 45 words, the response is treated as too brief and the next provider is tried. This keeps Groq from silently returning a low-detail report without rejecting very small histories outright.

These notes are factual placeholders, not generated conclusions. All actual analytical prose comes from the configured AI provider.

### 5.12 Usage counters

After a successful provider generation, the backend increments a counter in MongoDB:

- `epsilon_count` for EPSILON
- `delta_count` for DELTA

The operation is an upserted `$inc`, so the collection is created automatically on first use. The counter is incremented inside the single-flight generation task, so it counts actual provider generations once each. Served-from-cache results do not increment it.

MongoDB writes in the current codebase are:

- aggregate usage counters (`epsilon_count`, `delta_count`);
- cached final AI analyses in `analysis_results` with a 24-hour TTL index and deterministic key. This is a temporary cache, not a saved-report or user-history feature.

### 5.13 Edge cases and how they behave

| Situation | Behaviour |
|---|---|
| A handle does not exist | Codeforces returns an error, and the API responds with a `type: 2` or `type: 3` error payload |
| A handle is unrated | Profile fields such as rating may be missing; the app is designed primarily for rated users |
| The user has few or no rated attempts | The skill model returns `available: false`; the analytics panel switches to factual fallback cards and the AI must say the sample is too small instead of inventing a profile |
| The user has no accepted problems | The tutor's full history becomes the candidate practice set |
| The user has already solved everything the tutor solved | The practice sheet is empty, and the progress panel shows full coverage |
| The tutor attempted a problem but never solved it | The problem may still appear, with a low or `0%` acceptance ratio and no usable solution link |
| A problem has multiple tags | It appears in every matching DELTA topic |
| A problem is unrated | It is skipped entirely |
| The Codeforces API is down or rate-limits the server | A `user.info` failure returns `type: 2`/`type: 3`; a `user.status` failure returns a `400` error message. `user.rating` and `problemset.problems` failures are logged and fall back to cached/stale/empty metadata so the sheet can still build with available data |
| Matching cached AI analysis exists for the current data | Base response embeds it with `analysisPending: false`; no `/analysis` call and no provider call are made |
| No matching cached analysis exists | Base response returns `analysisPending: true`; analytics render immediately and the frontend calls `/analysis` |
| Two identical `/analysis` requests arrive concurrently | Server-side single-flight returns the same in-flight promise, so only one provider generation runs |
| New submission, rating change, profile change, or prompt/model change | `dataFingerprint` / version / model signature changes, producing a new key and a fresh analysis |
| Cached analysis TTL expires | Entry is ignored and removed by TTL; the next request regenerates it on cache miss |
| MongoDB is unavailable or cache read/write fails | Cache errors are logged; requests continue using L1 memory or treat it as a miss. Counters still fail soft |
| Groq or Gemini returns malformed JSON, or valid JSON missing required fields / too brief | That provider is treated as failed; the next configured provider is tried. Failed output is never cached. If all fail, the analysis endpoint returns `type: 4` |
| No AI provider key is configured | The analysis endpoint returns HTTP `503` with `code: "AI_NOT_CONFIGURED"` and a message explaining which environment variables are missing |
| AI analysis fails while the sheet is open | The sheet stays usable; the Analysis section shows the specific failure reason and the only **Try again** button, while analytics and the practice problem grid remain visible |
| The user retries a failed analysis | The failed browser request is removed from the sheet page's `analysisRequests` map and the retry attempt token changes, so a fresh request runs and stale responses from earlier attempts are ignored |
| The sheet page remounts while analysis is loading | The frontend deduplicates the companion request by endpoint + `sheetId`, and the backend single-flight deduplicates identical analyses, so React StrictMode does not trigger duplicate AI requests |
| The prepared context cache entry expires before `/analysis` is called | The analysis endpoint recomputes the prepared sheet context from Codeforces before checking the result cache and calling AI |
| The analysis page is refreshed | React context is cleared and the user is redirected to the details form; resubmitting the same handles can reuse the persistent analysis cache |
| More than 5 requests are made in a minute | The API returns HTTP `429`; a cached analysis needs only the base request |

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

Returns the **EPSILON** (rating-wise) practice sheet, deterministic analytics, and ranked recommendations immediately, without waiting for AI. If a cached AI analysis exists for the current data fingerprint, it is embedded in the response too.

**Path parameters:**

| Parameter | Description |
|---|---|
| `user` | Codeforces handle of the person being analysed |
| `tutor` | Codeforces handle used as the benchmark |

**Success response (cache miss):**

```jsonc
{
  "type": 1,
  "status": "sheet",
  "sheetId": "f0d9d7f4-6b9e-4d4a-9f0f-4a3f1d7c2b11",
  "user": "alice",
  "tutor": "bob",
  "analysisPending": true,
  "analysis": null,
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
  ],
  "analytics": {
    // Same compact evidence summary as /analysis.
    "version": "skill-v1"
  },
  "recommendedProblems": [
    // Same ranked recommendation shape as /analysis.
  ]
}
```

On a cache hit the same response has:

```jsonc
{
  "analysisPending": false,
  "analysis": {
    "parsed": [
      "alice, overview...",
      [/* 28 rating items */],
      [/* 2-3 "What the pattern says" bullets */]
    ],
    "aiProvider": "groq",
    "aiModel": "openai/gpt-oss-120b",
    "cached": true
  }
}
```

**Notes:**

- `sheetId` identifies this generated sheet and is used by the frontend to deduplicate the companion analysis request.
- `analytics` and `recommendedProblems` are computed deterministically from Codeforces history and arrive with the base sheet, so the analytics panel renders immediately regardless of AI state.
- `analysisPending: false` with an embedded `analysis` object means the cached AI result was served from L1/L2; the client should not call `/analysis`.
- `analysisPending: true` with `analysis: null` means the client should request `/ratedQuestions/:user/:tutor/analysis`.
- The backend caches the prepared evidence context in memory for 15 minutes (max 200 entries) and successfully generated AI analyses in the two-level `analysis_results` cache keyed by mode + handles + data fingerprint + prompt/engine/model versions (24-hour default TTL). Practice sheets themselves are never stored.
- `ratedArray[r]` contains problems with rating `r * 100`. Each bucket is already sorted so the highest-ranked `recommendedProblems` appear first.
- `solution` is a Codeforces submission ID, or the string `"NA"` if no accepted submission was found.
- `acceptanceRate` is a string including the `%` sign.

### `GET /ratedQuestions/:user/:tutor/analysis`

Returns the **EPSILON** overview, per-rating analysis, analytics summary, and ranked recommendations. A matching cached result is returned immediately; on a cache miss the request waits on the AI provider chain, with concurrent identical requests deduplicated server-side.

**Path parameters:** same as above.

**Success response:**

```jsonc
{
  "type": 1,
  "status": "analysis",
  "sheetId": "f0d9d7f4-6b9e-4d4a-9f0f-4a3f1d7c2b11",
  "aiProvider": "groq",
  "aiModel": "openai/gpt-oss-120b",
  "cached": false,
  "parsed": [
    "alice, your problem-solving data has been compiled...",
    [
      {
        "rating": 800,
        "analysis": "1. The dominant verdict at this rating is WRONG_ANSWER..."
      }
    ],
    [
      "Your estimated level sits far above your current rating, so your practice strength is not yet showing up in contests.",
      "Most eventual solves need retries, which means first-attempt accuracy is much lower than your overall solve level."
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
- `parsed[2]` is the 2–3 bullet **What the pattern says** summary, rendered above the selected analysis in the Analysis section.
- `aiProvider` is `"groq"` or `"gemini"` and identifies which provider produced the analysis.
- `aiModel` is the configured model ID that produced the analysis (`openai/gpt-oss-120b` or `gemini-3.8-flash` by default), and is what the Analysis footer displays.
- `cached` is `true` when the result came from the persistent L1/L2 cache without calling a provider, and `false` when this request generated a new result. Cache hits are instant and return the same `parsed`/`aiProvider`/`aiModel`.
- `recommendedProblems` is the ranked list produced by the evidence engine. It contains the predicted solve probability, tutor effort, global solve count, and a short reason for each recommendation.
- `analytics` is the compact, UI-ready summary of the evidence engine used by the frontend analytics panel. It contains `player`, `skill`, `momentum`, `failureModes`, `topicSignals`, `ratingBands`, `tutor`, `ratingHistory`, `language`, `recommendedProblems`, and `dataQuality`. It is `null` only if evidence computation failed.
- The deterministic cache key includes mode, lowercased handles, data fingerprint, prompt version, engine version, and model signature. A changed Codeforces history, prompt, engine, or model produces a different key.
- If the prepared context is missing or expired, this endpoint recomputes it from Codeforces before checking the analysis cache and calling AI.
- Concurrent identical requests are deduplicated by an in-process single-flight map, so only one provider generation runs per key.
- Failed provider calls are never cached. If every configured AI provider fails, this endpoint returns HTTP `502` (`type: 4`) or HTTP `503` when no provider key is configured.

### `GET /topicWiseCF/:user/:tutor`

Returns the **DELTA** (topic-wise) practice sheet, deterministic analytics, and ranked recommendations immediately, without waiting for AI. If a cached AI analysis exists for the current data fingerprint, it is embedded too.

**Path parameters:** same as above.

**Success response (cache miss):**

```jsonc
{
  "type": 1,
  "status": "sheet",
  "sheetId": "7a5c2f80-3e9d-41c1-9b52-0b0f7a4b6e21",
  "user": "alice",
  "tutor": "bob",
  "analysisPending": true,
  "analysis": null,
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
  ],
  "analytics": {
    "version": "skill-v1"
  },
  "recommendedProblems": []
}
```

On a cache hit, `analysisPending` is `false` and `analysis` contains `{ parsed, aiProvider, aiModel, cached: true }` exactly as in the EPSILON base response.

**Notes:**

- `questionArray[i]` contains problems for topic `i`. Each bucket is already sorted so the highest-ranked `recommendedProblems` appear first.
- A problem can appear in multiple topic arrays if it has multiple tags.
- `analytics`, `recommendedProblems`, caching, and `analysisPending` behave the same way as in the EPSILON base endpoint.

### `GET /topicWiseCF/:user/:tutor/analysis`

Returns the **DELTA** overview, per-topic analysis, analytics summary, and ranked recommendations. Cache hits are instant; cache misses call the provider chain with the same single-flight deduplication as EPSILON.

**Path parameters:** same as above.

**Success response:**

```jsonc
{
  "type": 1,
  "status": "analysis",
  "sheetId": "7a5c2f80-3e9d-41c1-9b52-0b0f7a4b6e21",
  "aiProvider": "gemini",
  "aiModel": "gemini-3.8-flash",
  "cached": false,
  "parsed": [
    "alice, here is a structured evaluation...",
    [
      {
        "topic": "implementation",
        "analysis": "1. The dominant verdict in this topic is WRONG_ANSWER..."
      }
    ],
    [
      "Your estimated level sits far above your current rating, so your practice strength is not yet showing up in contests.",
      "Most eventual solves need retries, which means first-attempt accuracy is much lower than your overall solve level."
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
- `parsed[2]` is the 2–3 bullet **What the pattern says** summary, with the same meaning and validation as in EPSILON.
- `cached`, `recommendedProblems`, and `analytics` have the same meanings and shapes as in the EPSILON analysis response.
- The cache key includes mode `delta`, so EPSILON and DELTA results never collide even for the same handles and data fingerprint.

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
  "code": "AI_PROVIDERS_FAILED",
  "message": "Groq hit its rate limit and Gemini timed out. Wait a moment before trying again."
}
```

AI failures return HTTP `502` when every configured provider fails, or HTTP `503` when no AI provider key is configured. The `code` is `AI_PROVIDERS_FAILED` or `AI_NOT_CONFIGURED`. The message summarises the safe failure category for each provider (rate limit, timeout, rejected key, missing model, invalid/empty response, provider outage, or network failure) without exposing raw provider responses or credentials. The frontend also maps client-side timeouts, network failures, and HTTP `429` responses to clear messages, and renders only one **Try again** button for the whole report error state.

Common causes:

- Invalid or non-existent Codeforces handle.
- Codeforces API rate limiting or downtime.
- Every configured AI provider failing, timing out, or returning unusable JSON (on a cache miss).
- No AI provider key configured.
- MongoDB counter or analysis-cache failure (logged, but does not normally fail the request; cache reads fall back to L1 memory).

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

These counter objects are computed on every base request but are only used by the legacy fallback prompt when the evidence engine fails. Normal prompts receive the compact evidence pack from section 5.8; they do not receive these raw nested arrays.

### Frontend state

The frontend keeps the generated sheet responses in two React contexts (plus a theme context):

- `RatedDataContext` — EPSILON sheet response
- `TopicDataContext` — DELTA sheet response
- `ThemeContext` — active theme and toggle (persisted separately under `localStorage` key `codeforge-theme`)

Other UI state is local to the sheet page/component: the selected rating or topic, the problem sort mode and shuffle seed, and the analysis request status, error, attempt token, and retry state. A module-level `analysisRequests` map deduplicates companion `/analysis` fetches by endpoint + `sheetId`; failed entries are deleted so a retry runs, and stale responses are ignored.

The sheet data is **in memory only**. Refreshing the analysis page clears the contexts, and the page redirects back to the details form with a toast message.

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
│  Statistics / evidence      │
│  Prepared context cache L1  │
│  Analysis cache L1 + L2     │
│  Single-flight dedupe       │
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
│ rating        │
│ problemset    │
└───────────────┘
        │
        ▼
┌──────────────────────────────┐
│           MongoDB            │
│ epsilon_count / delta_count  │
│ analysis_results (TTL cache) │
└──────────────────────────────┘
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
| Mongoose | MongoDB connection, usage counters, persistent analysis cache |
| Native `fetch` | Groq and Gemini REST calls with timeouts |
| express-rate-limit | Per-IP throttling |
| dotenv | Environment variable loading |
| cors | Cross-origin configuration |
| Node.js built-in test runner (`node --test`) | Offline backend unit tests |

### External services

| Service | Usage |
|---|---|
| Codeforces public API | Profile, submission, contest-rating, and problemset metadata |
| Groq (`openai/gpt-oss-120b` by default) | Primary natural-language analysis |
| Google Gemini (`gemini-3.8-flash` by default) | Fallback natural-language analysis |
| MongoDB | Usage counters and TTL-cached final AI analysis results |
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
│   │   ├── analysisResultCache.js  # Fingerprint + L1/Mongo TTL cache + single-flight dedupe
│   │   ├── analysisEngine.js       # 1PL skill model, topic/rating profiles, recommendations
│   │   ├── codeforcesData.js       # user.rating + problemset.problems caches
│   │   └── evidenceFormat.js       # Compact evidence formatting for prompts
│   ├── test/
│   │   ├── aiAnalysis.test.js      # Aggregation, normalisation, provider failover
│   │   ├── analysisEngine.test.js  # Outcomes, logistic fit, evidence contract, prompts
│   │   └── analysisResultCache.test.js # Fingerprints, cache keys, L1/L2, single-flight
│   └── routes/
│       ├── ratedQuestions.js       # EPSILON sheet + /analysis routes + rating stats
│       ├── ratedQuestionsAI.js     # Rating prompt + response normalisation
│       ├── topicWiseCF.js          # DELTA sheet + /analysis routes + topic stats
│       ├── topicWiseAI.js          # Topic prompt + response normalisation
│       └── topicWiseLC.js          # Empty placeholder; not mounted
│
├── frontend/
│   ├── index.html                  # Pre-React theme script + fonts
│   ├── README.md                   # Default Vite template (not CodeForge docs)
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
│       │   ├── problemSortControl.jsx # Practice problem sort menu + shuffle
│       │   ├── questionPallete.jsx # Clustered problem grid
│       │   ├── selectRandom.jsx    # Random top-user suggestions
│       │   └── siteFooter.jsx      # Sheet footer + README methodology link
│       ├── context/
│       │   ├── ThemeProvider.jsx   # Applies + persists the active theme
│       │   ├── ratedDataContext.jsx
│       │   └── topicDataContext.jsx
│       ├── utils/
│       │   ├── problemSort.js      # Client-side problem sorting + seeded shuffle
│       │   └── text.js             # Shared topic/model/text formatting
│       ├── componentsCSS/          # One CSS file per component/page
│       └── assets/                 # Icons
│
├── .gitignore
├── LICENSE                         # MIT licence
└── README.md
```

---

## 10. Running the project locally

### Prerequisites

- Node.js 20.19+ or 22.12+ (Vite 7 requires a recent Node version; this codebase has been used with Node 22)
- npm
- A Groq API key and/or a Google Gemini API key (at least one is required for AI analysis)
- A MongoDB connection string (used for usage counters and the shared persistent analysis cache; the in-memory L1 cache still works without it)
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

The server logs which providers are active (names only, never keys):

```text
AI providers configured: groq
DB CONNECTED Successfully
Server running on http://localhost:5000
```

Run the offline backend tests (37 tests: 20 AI normalisation/failover, 11 evidence engine, 6 result-cache; no network, API keys, or MongoDB required) with the Node built-in test runner:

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
| `DB_CONNECTION` | Backend | Yes, for intended operation | MongoDB connection string for usage counters and the persistent `analysis_results` TTL cache; failures are caught and logged |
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
| `ANALYSIS_RESULT_TTL_MS` | Backend | Optional | TTL for persisted final AI analyses in memory and MongoDB; defaults to 24 hours (`86400000`) |
| `ANALYSIS_RESULT_MEMORY_ENTRIES` | Backend | Optional | Maximum L1 in-memory analysis entries per process; defaults to `500` |
| `PORT` | Backend | Recommended | HTTP port; defaults to `5000` locally |
| `FRONTEND_ORIGIN` | Backend | Optional | Single frontend origin allowed by CORS; defaults to `http://localhost:5173` |
| `VITE_API_URL` | Frontend | Optional | Backend API base URL; set in `frontend/.env` locally and in the Vercel project in production |

Local environment templates are provided at `backend/.env.example` and `frontend/.env.example`.

AI provider troubleshooting:

- Leaving `GROQ_MODEL` or `GEMINI_MODEL` unset is valid; the defaults in the table above are used.
- Only providers with a non-empty API key are called. A provider appears in an analysis error only if it was actually attempted, so check both `GEMINI_API_KEY` and the legacy `AI_API_KEY` in the backend environment if Gemini is mentioned unexpectedly, and remove stale or placeholder values for providers you do not intend to use.
- A provider returning HTTP 200 with valid JSON that fails the analysis contract (missing overall/items/pattern summary or too-brief items) is reported as an incomplete or invalid response, not as a provider outage.

### Performance characteristics

**Base sheet request** (`GET /ratedQuestions/:user/:tutor` or `/topicWiseCF/:user/:tutor`):

- 1 Codeforces `user.info` request (both handles).
- 2 Codeforces `user.status` requests (one per handle; always live so the data fingerprint reflects the latest submissions).
- 1 Codeforces `user.rating` request for the analysed user (cached 10 minutes).
- 1 Codeforces `problemset.problems` request behind a 6-hour cache.
- One in-memory evidence build: problem states, a logistic skill fit, topic/rating profiles, analytics, recommendations, and a data fingerprint.
- One deterministic analysis-cache lookup (L1 memory, then MongoDB L2 if needed).
- Stores the prepared context in the 15-minute in-memory cache and returns the practice sheet, analytics, recommendations, and — on a cache hit — the cached analysis immediately.

**Companion analysis request** (`GET .../analysis`):

- Reads the prepared context from the 15-minute in-memory cache (recomputing only if the entry is missing or expired).
- Checks the final analysis cache again; on a hit, returns immediately without contacting any provider.
- On a miss, runs one single-flight provider generation: 1 Groq request; if Groq fails, 1 Gemini request as fallback.
- On success, upserts the result into `analysis_results` in MongoDB with `expiresAt` and a TTL index, and increments the usage counter once.
- Failed generations are not cached.

**Typical request counts**

| Scenario | HTTP requests to backend | LLM calls |
|---|---|---|
| First uncached sheet | 2 (base + `/analysis`) | 1 successful generation |
| Repeat sheet with unchanged Codeforces data | 1 (base only; `analysisPending: false`) | 0 |
| Same sheet reopened after backend restart | 1 (base loads from MongoDB L2) | 0 |
| Two concurrent identical `/analysis` calls | 2 | 1 (single-flight) |
| Codeforces data changed | 2 | 1 (new fingerprint key) |

Practice sheets themselves are **never persisted**; they are regenerated from live Codeforces data on demand. The persistent cache stores only the final AI output and expires it with TTL. Codeforces metadata caches keep `problemset.problems` (a large payload) and `user.rating` from being refetched within their TTLs. `user.status` is intentionally not cached so the fingerprint detects new submissions immediately.

The Codeforces submission request asks for `count=1000000000`, so the response can be large for very active users. The evidence engine caps each logistic fit at `SKILL_MAX_STATES_PER_FIT` states (4000 by default).

### Rate limiting

The global limit is 5 requests per minute per IP. An uncached sheet generation uses two requests (base sheet + `/analysis`), so under normal use a user can generate two uncached sheets per minute before the next request is limited. A sheet whose analysis is cached needs only the single base request, so repeated visits fit comfortably inside the limit.

### Privacy

- Only public Codeforces data is read: handles, ratings, avatars, submissions, verdicts, and tags.
- No Codeforces password, cookie, or private data is requested.
- The computed evidence pack and the user/tutor handles are sent to the configured AI providers in `AI_PROVIDER_ORDER` (default: Groq first, Google Gemini as fallback; unconfigured providers are skipped) for analysis.
- MongoDB stores aggregate usage counters and a temporary cache of the final AI analysis keyed by mode, handles, data fingerprint, prompt/engine/model versions, with a 24-hour TTL by default. Practice sheets, raw submissions, and analytics are not stored in MongoDB, and there is no user account or report history.
- Browser `localStorage` stores only the theme preference under `codeforge-theme`; handles, sheet data, and analysis text live in React memory and are cleared on refresh.
- Server logs may contain error details and short provider failure summaries.
- The app has no authentication, so anyone who can reach the API can use it (subject to rate limiting).

---

## 12. Known limitations

### Product limitations

- **Codeforces only.** The repository contains an empty `topicWiseLC.js` placeholder, but there is no working LeetCode integration.
- **No saved reports or report history.** The live dashboard lives only in React context, so refreshing the page loses the current view and redirects to the form. The final AI output is cached temporarily in MongoDB by data fingerprint (see [Caching and optimization](#59-caching-and-optimization)), but there is no user-facing archive or shareable report URL.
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

- **Limited automated tests.** There are 37 offline tests run by `node --test`: `backend/test/aiAnalysis.test.js` (20 tests covering JSON extraction, aggregation, normalisation, provider failover, and safe error reporting), `backend/test/analysisEngine.test.js` (11 tests covering problem outcomes, the logistic fit, the evidence contract, and evidence-grounded prompts), and `backend/test/analysisResultCache.test.js` (6 tests covering data fingerprints, versioned cache keys, L1/L2 persistence, graceful DB fallback, single-flight deduplication, and failure behaviour). There are no route-level HTTP integration tests, frontend unit tests, or end-to-end tests.
- **No CI/CD workflow.** There is no GitHub Actions or equivalent configuration.
- **Frontend lint is not clean.** `npm run lint` currently reports exactly two errors — `react-refresh/only-export-components` in `frontend/src/context/ratedDataContext.jsx` and `frontend/src/context/topicDataContext.jsx`. Targeted ESLint on other changed files passes.
- **No backend linting or formatting configuration.**
- **No TypeScript or runtime schema validation.**
- **No short-lived Codeforces submission cache.** `problemset.problems`, `user.rating`, and final AI analyses are cached, and prepared evidence is cached for 15 minutes, but `user.status` and `user.info` are fetched live on every base request so the data fingerprint is current. A short TTL cache for `user.status` could be added later if Codeforces latency becomes a bottleneck.
- **Limited error handling.** Some network or AI parse failures can surface as generic server errors.
- **No request validation** for Codeforces handle format.
- **No pagination** for very long problem lists.
- **No Docker or infrastructure-as-code setup.**
- **Some dead or placeholder code**, including the empty `topicWiseLC.js` route and the unused `react-circular-progressbar` dependency in `frontend/package.json` (not imported under `frontend/src`).

---

## 13. Roadmap

Potential next steps, roughly in priority order:

1. Expand the test suite with route-level integration tests, frontend tests, and a mocked provider suite.
2. Add GitHub Actions for lint, build, and tests.
3. Add request validation and consistent error responses.
4. Add optional short-lived `user.status` / `user.info` caching and a Redis L2 adapter for high-traffic multi-instance deployments.
5. Persist reports and support shareable report links (separate from the temporary AI cache).
6. Add route-level/top-level React error boundaries and keep refining the existing skeleton states (sheet overview/analysis skeletons and the analytics fallback).
7. Unify duplicated frontend topic/verdict lists and rating bounds with a shared module — the backend already centralises its vocabulary in `backend/config/analysis.js`, while the frontend still duplicates the topic/tag list.
8. Add an in-app methodology page for how the analysis is computed; the sheet footer currently links to this README's `#5-how-the-analysis-works` anchor on GitHub.
9. Replace the hard-coded top-user snapshot with a live Codeforces leaderboard fetch.
10. Add LeetCode support if the product direction requires it.
11. Add rate-limit exemptions or stricter limits only on expensive analysis routes.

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

- Target difficulty (40%): predicted solve probability from your skill model, peaking at 55% (closest to the 40–70% target band).
- Topic weakness (20%): the gap in your profile for the problem's topic.
- Previously failed (15%): you attempted the problem before without solving it.
- Near miss (10%): you were close on an earlier attempt.
- Tutor effort (7%): the tutor needed multiple attempts, so the problem is more instructive.
- Global solved count (4%): how commonly solved the problem is across Codeforces.
- Freshness (4%): you have never attempted it.

The engine keeps the top 20 candidates while limiting each topic and rating band to at most 4 picks for variety. In the UI, the default **Recommended** sort shows the backend's pre-ranked order: matching recommended problems appear first in each bucket, followed by the remaining (non-recommended) problems in their original order. The other sort options (newest/oldest, tutor acceptance, random) are client-side re-sorts of that same list. The full ranked list is also returned as `recommendedProblems`, while the analytics panel shows the top ranked picks with predicted solve probabilities and reasons.

### Why is a problem showing `NA` for the solution?

The tutor has no accepted submission for that problem in the fetched history, or the acceptance rate is `0%`. The UI treats `0%` as unavailable.

### Why do I see different results on refresh?

You should not, if both users' Codeforces data and the prompt/model configuration have not changed — the cached AI analysis is keyed by a fingerprint of that data. However, a page refresh clears the in-memory React context, so you are sent back to the form and must submit again; resubmitting the same handles reuses the persistent cache when the fingerprint matches.

### Why do I get a 429 error?

The backend allows 5 requests per minute per IP across all routes. An uncached sheet uses two requests (base + `/analysis`), while a cached sheet needs only the base request.

### Can I use it on my phone?

Yes. The layout is responsive: the navigation collapses into a hamburger menu (the theme switch stays visible), the details form stacks to one column, the dashboard report and top-users rail stack, the rating/topic selector scrolls horizontally with edge fades, the sticky control bar becomes static, and the problem grid drops from three columns to two and then one. The sort menu remains a full keyboard-accessible popup on small screens, and toast containers use 12px side padding.

### Is the AI analysis saved?

Not as a permanent user report. The final AI output is cached temporarily in the MongoDB `analysis_results` collection so the same Codeforces history does not trigger another LLM call. The cache entry is keyed by mode, handles, data fingerprint, prompt/engine version, and model signature, and expires automatically via a TTL index (24 hours by default). Practice sheets, raw submissions, and analytics are never stored; only aggregate usage counters and this temporary analysis cache are written to MongoDB.

### What happens if MongoDB is unavailable?

The app still works in a degraded mode. The final analysis cache runs L1 in process memory; if L2 MongoDB reads or writes fail, errors are logged and the request continues using L1 or a cache miss, so an analysis can still be generated and cached for the life of the backend process. Usage-counter writes also fail soft and are ignored. The trade-offs are that cache entries do not survive a backend restart or share across backend instances, and counters are not updated until MongoDB is back. Codeforces submission history is fetched live regardless.

---

## 15. Credits and licence

- **Codeforces** for the public API and problem data.
- **Groq** and **Google Gemini** for the natural-language analysis.
- **React, Vite, Express, MongoDB, and the open-source ecosystem** for the underlying stack.
- **Author/contact:** the navbar links to the author's LinkedIn profile.

CodeForge is released under the [MIT License](LICENSE). See the `LICENSE` file in the repository root for the full licence text.

CodeForge is an independent project and is not affiliated with or endorsed by Codeforces.
