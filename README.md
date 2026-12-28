# civic-dashboard-kit

[![Test](https://github.com/cardelljo/civic-dashboard-kit/actions/workflows/test.yml/badge.svg)](https://github.com/cardelljo/civic-dashboard-kit/actions/workflows/test.yml)
[![License: Apache 2.0](https://img.shields.io/badge/License-Apache%202.0-blue.svg)](LICENSE)

Data-acquisition clients, a source-provenance contract, and an append-only
observations store for building **honest, sourced civic data dashboards** —
the kind where every number a user sees can be traced back to exactly where
it came from and when.

It grew out of three real, shipped Memphis/Shelby County civic dashboards
([901justice](https://901justice.bluffcitytech.com), 901education, 901economy)
that each needed the same handful of things — pull Census/BEA/FRED/ArcGIS
data, extract numbers from PDF reports without fabricating anything, track
where every published figure came from, and never let sample or unreviewed
data pass as live — and kept re-solving them separately until a shared
package made more sense than a third copy-paste.

> **Scope: this package has two halves, published from this one repo.** A
> Python distribution installed with pip (`pyproject.toml`, imports as
> `toolkit.*`) and a small TypeScript package installed with npm
> (`package.json`, `ui/`) — the canonical `DataStatus` union and the data-status
> UI that renders it. Everything below describes the Python half except
> [Adopting the TypeScript half](#adopting-the-typescript-half); the two share a
> repo so the status vocabulary cannot drift, and
> [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) §7 records why, with the cost.

## Why this exists

Most dashboard tooling optimizes for showing a number. This one optimizes
for **never showing a number you can't back up.** Concretely:

- **Every dataset carries a provenance contract** (`snapshot.py`): source,
  fetch timestamp, script, and an explicit `isSample`/`status` flag. A
  dashboard built on this can't accidentally present placeholder or
  unreviewed data as if it were real — the contract makes that a validation
  failure, not a judgment call left to whoever wrote the last commit.
- **Storage is append-only** (`observations.py` / `postgres_store.py`): a
  revised value is a new row from a new run, never an overwrite. A metric a
  source stops publishing keeps its history. Nothing is ever silently lost
  or quietly corrected.
- **AI-assisted extraction gets a human gate, not a rubber stamp**
  (`postgres_store.py`'s `record_run(status="pending_review")` /
  `approve_run` / `reject_run`): a value an LLM pulled from a PDF cannot
  reach a dashboard until a person has actually reviewed it against the
  source. This isn't a hypothetical safeguard — an earlier build of one of
  the three dashboards this toolkit powers merged a batch of fabricated
  placeholder values mislabeled as live data; the review gate exists
  specifically so that failure mode is structurally harder to repeat, not
  just a code-review habit to remember.
- **Regex before AI.** Deterministic parsing is auditable and free; an LLM
  is the fallback for layout drift a regex can't handle, never the first
  resort (`pdf_report.py`).
- **Aggregate-first, no person-level data.** Prefer server-side aggregation
  and published aggregate files; this toolkit is not built for, and should
  not be used for, storing individual-level records.

If your dashboard doesn't care about any of that, plenty of lighter tools
will serve you better. If it does, that's what this is for.

## Installing

```
pip install "civic-dashboard-kit @ git+https://github.com/cardelljo/civic-dashboard-kit.git@main"
```

Optional extras keep heavier dependencies out of projects that don't need them:

```
pip install "civic-dashboard-kit[ai] @ git+https://github.com/cardelljo/civic-dashboard-kit.git@main"        # pymupdf, anthropic, openai, google-generativeai, langextract
pip install "civic-dashboard-kit[postgres] @ git+https://github.com/cardelljo/civic-dashboard-kit.git@main"  # psycopg2-binary
```

The base install has neither extra — just `requests`.

**The distribution name is `civic-dashboard-kit`; the importable module is
`toolkit`** — i.e. `from toolkit.census import AcsClient`, not
`from civic_dashboard_kit.census import ...`. This is a deliberate,
PyYAML-style divergence (ships as `PyYAML`, imports as `yaml`): the code
originally lived inside one dashboard's local `toolkit/` directory, and
keeping the import path stable meant every existing consumer needed zero
code changes when this package moved to its own repo.

A pinned version tag is safer than tracking `@main` once you depend on this
from a production pipeline — see [Versioning](#versioning).

## Quickstart

**Census ACS** (detail + subject tables, county/tract/MSA/place cuts):

```python
from toolkit.census import AcsClient

acs = AcsClient(year=2023)
acs.county("B19013_001E", state="47", county="157")       # {'B19013_001E': '54476', 'NAME': 'Shelby County, Tennessee'}
acs.msa("B19013_001E", cbsa="32820")                        # Memphis MSA cut
acs.place("B19013_001E", place="48000", state="47")         # Memphis city cut
acs.pct("S1701_C03_001E", "S1701_C01_001E")                 # convenience: numerator/denominator*100
```

**FRED** (series observations, monthly/annual economic series):

```python
from toolkit.fred import FredClient

fred = FredClient(api_key="...")
fred.series_observations("MPHNA", start="2020-01-01")
# -> [{"date": "2020-01-01", "value": 654200.0}, ...] -- FRED's "." missing-value
#    sentinel is dropped, never parsed as 0
```

**BEA Regional** (GDP by area — nominal, chained, by-industry):

```python
from toolkit.bea import BeaClient

bea = BeaClient(api_key="...")
bea.regional_gdp(table_name="CAGDP1", geo_fips="47157", year="2023", line_code="3")
# -> [{"geo_fips": "47157", "geo_name": "Shelby", "period": "2023", "value": 85672928.0}]
#    thousands of dollars
```

**County, state, and BEA region only — the Regional dataset has no metro-area
GDP**, and a CBSA code raises rather than returning empty. Verified against the
live API; see `bea.py`'s module docstring for the evidence and what to do
instead.

**ArcGIS Feature Service** (server-side aggregation, not raw record dumps):

```python
from toolkit.arcgis import FeatureService, date_where

svc = FeatureService("https://services.arcgis.com/.../FeatureServer/0")
svc.count_by("category")                                    # server-side groupBy/outStatistics
date_where("incident_date", start, end)                      # a WHERE clause helper
```

**The source-provenance contract** — every dataset your pipeline produces
should carry this:

```python
from toolkit.snapshot import build_meta, validate_meta

meta = build_meta(
    source_key="acs-median-income", source_name="Census ACS 5-year",
    script="pipeline/fetch_acs.py", record_grain="county-year",
    how_to_update="Run: python3 pipeline/fetch_acs.py",
    notes="Median household income, Shelby County.",
    is_sample=False, status="live", tier="T1",
)
data = {"_meta": meta, "rows": [...]}
validate_meta("data/income.json", data, "acs-median-income", "county-year")  # raises on contract violations
```

**Storing what you fetch** — pick one of two stores based on scale (see
[Choosing a store](#choosing-a-store-observationspy-vs-postgres_storepy)):

```python
# Low/moderate volume -- NDJSON ledger materialized into an in-memory SQLite:
from toolkit.observations import Observation, record_run, append, load, latest

run_id = record_run(root, source_key="acs-median-income", source_name="Census ACS",
                     script="pipeline/fetch_acs.py", fetched_at="2026-01-01T00:00:00")
append(root, "acs-median-income", run_id,
       [Observation(metric_id="median-hh-income", geography_id="47157",
                     period="2023", value=54476.0)])
latest(load(root), "median-hh-income", geography_id="47157")

# Higher volume, many geographies/cadences, needs a human-review gate -- Postgres:
from toolkit.postgres_store import Observation, record_run, append, latest, approve_run

run_id = record_run(conn, source_key="acs-median-income")
append(conn, "acs-median-income", run_id, tier="T1",
       observations=[Observation(indicator_id="median-hh-income", geography_id="shelby-county",
                                  period="2023", value=54476.0, vintage="ACS 2023 5-year")])
latest(conn, "median-hh-income", geography_id="shelby-county")
```

**AI-assisted PDF extraction** (regex-first, AI-fallback, never the reverse):

```python
from toolkit.pdf_report import download_pdf, extract_text, extract_metrics

pdf = download_pdf(url, cache_dir)
text = extract_text(pdf)
values = extract_metrics(
    text,
    schema={"totalSeats": "Total funded pre-K seats countywide"},
    regex_extractors={"totalSeats": r"Total\s+Seats\D*([\d,]+)"},
    context="Shelby County Pre-K annual report",
)
# extract_metrics() tries each regex_extractor first; toolkit.ai_extract
# (Anthropic/OpenAI/Google, auto-detected from whichever API key is set)
# only fills in fields the regex patterns didn't find.
```

## Data acquisition resources

- [Tennessee education workbook pulls](docs/TDOE_FILE_PULLS.md) — how 901education's
  scheduled jobs and bundle downloader get TDOE files through the state's kidcentral
  content host, with provenance checks and the browser-download fallback.

## Module reference

| Module | What it does |
|---|---|
| `ui/GeographyTag.tsx` | Generic area-level chip, named by a dashboard-supplied `JurisdictionConfig`, with notes available on tap or keyboard focus. Also accepted through `SourceLine`'s `geography` slot. |
| `ui/share/` | `ShareButton` (one icon; menu to share or copy a link to the block, and share or download a PNG of it with its link printed underneath) `ShareCredit` (sets a bold credit line and a "powered by" for every share image under it) `ShareTargets` (adds that button to every `.stat-card` heading on a page, without editing each card) and `ShareHashScroller` (lands a shared `#block` link after charts finish laying out). Image rendering via `html-to-image`, loaded only on tap. |
| `ui/feedback/` | `FeedbackBand`: a "help build this dashboard" band with a feedback form behind one button (kind of input, message, what brought them, optional email and updates opt-in, plus the page and section). Posts form-encoded to one shared webhook (civic-dashboard-pipeline's `n8n/dashboard-feedback.json`); renders nothing without an `endpoint`. Honeypot field for bots. |
| `checks/rendered-copy.mjs` | Redesign Phase 0 check, as the `check-rendered-copy` bin: fails when a static export's visible text shows internal working language (job numbers, "this session", repo or data file names, fetch-log talk, placeholder copy, review stamps). Also exports `RULES`, `visibleText`, `findProblems` and `checkDir`. |
| `ui/officeTerms.ts` | Officeholder-term markers for trend charts (`termMarkers`, `decimalYear`, `OfficeholderConfig`). Pure placement arithmetic: the dashboard supplies its own terms keyed by its own geography ids and draws the markers in its chart library. |
| `census.py` | Census ACS (detail + subject tables; county/tract/MSA/place) and BLS time series. No API key required at moderate volumes. |
| `fred.py` | FRED (Federal Reserve Economic Data) series-observations client. Drops FRED's `.` missing-value sentinel rather than parsing it as zero. Free API key. |
| `bea.py` | BEA Regional API client — GDP-by-area tables (nominal, chained/real, by-industry). Free API key. |
| `arcgis.py` | ArcGIS Feature Service queries with server-side aggregation (`outStatistics`/`groupBy`) — aggregate-first, not raw record dumps. |
| `ai_extract.py` | Multi-provider (Anthropic/OpenAI/Google) structured extraction from unstructured text. Provider auto-detected from whichever API key is set. |
| `pdf_report.py` | Recurring-PDF pipeline: download → text extraction → regex-first parsing, AI-fallback only for what regex can't find. |
| `geo.py` | Dependency-free shapefile → GeoJSON conversion, including a TN State Plane → WGS84 transform and ring simplification. No GDAL/geopandas. |
| `snapshot.py` | The source-provenance contract: `build_meta()` (writer) and `validate_meta()`/`validate_unique_ids()` (validators). |
| `observations.py` | Append-only store: `Observation` dataclass + an NDJSON ledger materialized into an in-memory SQLite `observations_current` view. No server needed. |
| `metrics.py` | A metric-ID registry pattern (label/unit/good-direction/description per metric) — pairs with `observations.py`. |
| `postgres_store.py` | Same `Observation`/append-only design as `observations.py`, against a live Postgres connection — for higher data volume. Also implements the human-review gate for AI-extracted data (`pending_review` → `approve_run`/`reject_run`), with no external ticketing system required. `Observation`'s `unit`/`row_key`/`dimensions` are optional: `append()` names those columns only when a batch sets them, so a schema without them is unaffected. `dimensions` is an open JSONB dict so a dashboard's own axes need no toolkit change. |
| `eligibility.py` | Publication eligibility gate: `is_publishable()` decides whether a figure may be quoted as a standalone persuasive claim outside the dashboard (blocks sample/gap-status and suppressed values), keyed off the same `_meta`/`DataStatus` contract as `snapshot.py`. Takes the caller's `data/` directory as a parameter — no assumption about where it lives relative to the consuming repo. |
| `pipeline/` | The shared pipeline container (`docs/ARCHITECTURE.md` §1.3). `registry` reads each dashboard's own `pipeline.json` (jobs and their commands, manual-only jobs, seed step, migrations, one-time jobs; standard library only). `migrate` rehearses, applies once, records and restores a dashboard's database migrations, refusing any connection that is not that dashboard's schema. `post_deploy` is the Coolify post-deployment command: seeds, then migrations, then one-time jobs, per dashboard. `runner` is the internal FastAPI dispatcher n8n calls at `POST /run/{dashboard}/{job}` (`server` extra). Every job runs as a subprocess in its own checkout, with its own interpreter and database role. |

## Choosing a store: `observations.py` vs. `postgres_store.py`

These share a design, not an implementation, and the choice is about scale,
not preference:

- **`observations.py`** (NDJSON ledger → in-memory SQLite): right for a
  single-geography, low/annual-cadence dashboard — realistically, low
  thousands of rows even over many years of history. Zero infrastructure:
  the ledger is just files, committed to git alongside your code.
- **`postgres_store.py`**: right once you're pulling many sources across
  many geographies and cadences (weekly/monthly pulls × a peer-set of
  cities, say) — a git-committed ledger's commit size and diff-reviewability
  degrade past a point a real database doesn't. It's also the one with the
  human-review gate built in (`pending_review`/`approve_run`/`reject_run`),
  which only makes sense once you have an AI-extraction step producing
  values that need sign-off before publication.

Don't reach for Postgres by default — it's genuinely more moving parts to
run. Start with `observations.py`; move to `postgres_store.py` when the
NDJSON ledger's commit sizes or review burden actually become a problem, not
before.

> **For the 901 dashboards specifically, that choice is settled: all three use
> Postgres.** The scale reasoning above still holds generally, which is why both
> modules stay in the package — but it weighed only volume, and the deciding
> factor turned out to be that a git-committed ledger makes the data layer depend
> on a hosting account. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) §1.
> `observations.py` remains supported for genuinely file-shaped problems.

Once you are on Postgres, how the instance is laid out across dashboards — one
instance, one schema each, plus a shared PostGIS `geo` schema holding the
boundary polygons they all plot — is recorded in
[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Adopting the TypeScript half

One import path, no build step:

```tsx
import {
  DataStatusPanel, SampleBadge, SourceLine, resolveStatus,
  type DataSource, type DataStatus, type SourceLineProps,
} from 'civic-dashboard-kit';
```

`DataStatus` is the same six values `snapshot.build_meta()` writes and
`validate_meta()` now enforces — `live`, `mixed`, `sample`, `gap`, `manual`,
`report-backed`. `resolveStatus({ isSample, status })` is the
`status ?? (isSample ? 'sample' : 'live')` fallback for snapshots written before
`status` existed; use it rather than re-deriving the rule, so your own components
agree with these two.

These components take already-imported JSON or jurisdiction config as props
and fetch nothing, because every dashboard in this series is a static export.

### `GeographyTag` — jurisdiction-configured area labels

`GeographyLevel` is the generic level union: `city`, `county`, `school-district`,
`metro`, `state`, `nation`, and `peer-ring`. Each dashboard supplies its own
`JurisdictionConfig`; the kit includes no jurisdiction names or default places.

```tsx
import { GeographyTag, SourceLine, type JurisdictionConfig } from 'civic-dashboard-kit';

const jurisdiction: JurisdictionConfig = {
  city: { name: 'River city' },
  metro: { name: 'River metro', note: 'Nine surrounding counties.' },
};

<GeographyTag level="metro" jurisdiction={jurisdiction} />
<SourceLine source="Census ACS" vintage="2023"
  geography={{ level: 'metro', jurisdiction }} />
```

A chip with a note opens on tap/click or keyboard focus; blur or Escape dismisses
the note. A chip without a note is plain text. Missing config entries display the
generic level name, and unknown runtime levels display "Unknown geography".
The existing `geography="..."` string form of `SourceLine` remains supported.

### `ShareButton` — link to a block, or send a picture of it

```tsx
import { ShareButton, ShareHashScroller } from 'civic-dashboard-kit';

// once per page (a layout is fine)
<ShareHashScroller />

// inside any element with an id; the image is the nearest
// `data-share-capture` ancestor, else that element
<div id="jail-peers" data-share-capture>
  <h3>Jail rates, peer counties <ShareButton title="Jail rates, peer counties" /></h3>
  <Chart />
</div>
```

It renders one icon and no text. The menu offers **Share link** (where the Web
Share API exists) or **Copy link**, **Share image** (where the browser can share
files, i.e. most phones) and **Download image**. The image carries its link in a
footer line, so it still says where the data lives after it travels without the
link. The button marks itself `data-share-ignore`, so it stays out of the picture;
mark anything else to leave out the same way. Pass `image={false}` for a block that
does not picture well alone.

To credit the dashboard on every image, wrap the page once in `ShareCredit` (a root
layout is the place). The image footer then reads, in two lines, a bold credit and
the link with an optional "powered by" in front:

```tsx
<ShareCredit credit="901 Education · Stand for Children Tennessee" poweredBy="Powered by Bluff City Tech">
  {children}
  <ShareTargets />
</ShareCredit>
```

The footer stays small so the picture fills the image: the credit is 11px bold and
steps down to 9px to stay on one line, and wraps only past that, so a narrow phone
card keeps the whole credit. A `credit` or `poweredBy` prop on one `ShareButton` overrides the wrapper.
Without `ShareCredit` the footer is the link alone, as before.

To cover a whole page without editing each card, mount `<ShareTargets />` once
(next to `ShareHashScroller`). It finds each `.stat-card` with a heading, gives it
an id made from the heading if it has none, and puts a small `ShareButton` after
the heading. A heading-made id changes if the heading is reworded, so give a card
an explicit `id` when its link must stay stable. `data-share="off"` leaves a card out.

### `SourceLine` — the standard attribution line

Every figure is supposed to carry source and vintage. This fixes *how*:

```tsx
<SourceLine
  source="BEA Regional GDP"          // optional — vintage is promoted if absent
  vintage="2023"                     // optional — but not both
  sourceUrl="https://apps.bea.gov/…" // optional; wraps the source name
  geography="Memphis MSA"            // optional trailing context
  caveat="Revised quarterly."        // optional; accepts markup
/>
// → Source: BEA Regional GDP↗ · 2023 · Memphis MSA Revised quarterly.
```

Separators are `·` so an absent field leaves no stray punctuation. The form is
deliberately not configurable — a standard each dashboard restyles isn't one.
What *is* local: `className` defaults to `data-note`, which every dashboard
already defines with its own muted color, so the line picks up local theming
without importing a palette. Pass `className` to place it in a different slot
(justice's section subheaders, say).

**Attribution and caveats are separate values.** Today most caveats are fused
into the attribution string — `note="Source: TDOE TCAP Assessment Files. 2019-20
canceled and 2020-21 disrupted by COVID; treat those years with caution."` — which
makes them unsearchable and inconsistent. Split them:

```tsx
<SourceLine
  source="TDOE TCAP Assessment Files"
  vintage="2023-24"
  caveat="2019-20 canceled and 2020-21 disrupted by COVID; treat those years with caution."
/>
```

Not every `Source:` in your code is attribution. Some are genuine prose
paragraphs that happen to open with the word — those stay prose. Convert the
lines that are really *name + vintage + link*; see `docs/ARCHITECTURE.md` §7.1
for the inventory that drew the line.

### Install

```
npm install github:cardelljo/civic-dashboard-kit#351a0bbd     # pin a commit, not #main
```

Pin the same way the Python side does. `#main` means a push here can break your
build with no commit in your repo — [CHANGELOG.md](CHANGELOG.md) names which
half each release touched, so a JS consumer can tell which releases concern it.

### Four steps in the consuming app

Peer dependencies are `react` (18 or 19) and `lucide-react` (≥0.400.0); the
components import `useState` and six lucide icons and nothing else.

1. **`next.config.js`** — this package ships raw `.tsx`, so Next has to compile
   it:

   ```js
   const nextConfig = { transpilePackages: ['civic-dashboard-kit'] };
   ```

2. **`tailwind.config.ts`** — add the package to `content`, or **the components
   render unstyled.** Tailwind generates only classes it finds in `content`
   globs and does not scan `node_modules`. This fails silently: the markup mounts
   fine and simply has no styling.

   ```ts
   content: [
     './pages/**/*.{js,ts,jsx,tsx,mdx}',
     './components/**/*.{js,ts,jsx,tsx,mdx}',
     './app/**/*.{js,ts,jsx,tsx,mdx}',
     './node_modules/civic-dashboard-kit/ui/**/*.{js,ts,jsx,tsx}',
   ],
   ```

3. **Define `brand.blue`** in your Tailwind theme. `DataStatusPanel` uses
   `text-brand-blue` for its two "verify" links. Without the token those links
   inherit body color — legible, but not obviously links.

4. **Re-point your own `DataStatus`.** If your `lib/types.ts` declares the union,
   re-export it from here instead of keeping a second copy:

   ```ts
   export type { DataStatus } from 'civic-dashboard-kit';
   ```

Then delete `components/data-status/SampleBadge.tsx` and
`DataStatusPanel.tsx` and update their import sites. The component props are
unchanged (`<SampleBadge isSample={…} status={…} />`,
`<DataStatusPanel sources={…} />`), so nothing else moves.

### Verifying the swap

`npm run build` passing is not sufficient evidence in a repo with
`typescript.ignoreBuildErrors: true` — it will build straight through a type
error. Run `npx tsc --noEmit` explicitly, and look at the rendered panel: the
Tailwind step above is the one that fails without erroring.

Two different kinds of change here, worth reviewing differently:

- **`SampleBadge` / `DataStatusPanel` are a like-for-like lift.** Props are
  unchanged and the markup is identical to what your repo already had, so a clean
  type-check plus a rendered page is enough.
- **`SourceLine` changes what visitors see.** It standardizes a line the three
  dashboards render three ways, so adopting it *should* alter your output —
  `Source:` may move, punctuation changes, caveats separate from attribution.
  Read the diff on the page, not just the build log.

## Design principles

- **Toolkit modules are generic.** No dashboard-specific source URLs, field
  names, or narrative belongs here — that's what your own pipeline scripts
  are for. This package answers "how do I talk to the Census API," never
  "what does Shelby County's poverty rate mean."
- **Aggregate-first, always.** Prefer server-side aggregation and published
  aggregate files. This is not designed for, and should not be used for,
  person-level or record-level data.
- **Regex before AI.** Deterministic extraction is auditable and free; AI
  extraction is the fallback for layout drift, never the first resort.
- **Every output carries provenance.** Use `snapshot.build_meta()` so
  whatever renders your data can tell users exactly what they're looking at
  — and so a validation step can catch it if that stops being true.

## Versioning

Tagged releases (`v0.1.0`, ...) are the stable install target for anything
beyond local development — pin to a tag, not `@main`, once a real pipeline
depends on this:

```
pip install "civic-dashboard-kit @ git+https://github.com/cardelljo/civic-dashboard-kit.git@v0.1.0"
```

See [CHANGELOG.md](CHANGELOG.md).

## Used by

- [901justice](https://901justice.bluffcitytech.com) — the original source
  of most of these patterns, extracted here after two more dashboards needed
  the same code.
- 901education — added the append-only observations store and the
  provenance contract's `tier` field.
- 901economy — added `fred.py`, `bea.py`, MSA/place ACS cuts, and
  `postgres_store.py` (including the human-review gate).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

Apache 2.0 — see [LICENSE](LICENSE).

