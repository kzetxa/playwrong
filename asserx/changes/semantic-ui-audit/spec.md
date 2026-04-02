# Change: semantic-ui-audit

## Context

Replace screenshot-heavy Playwright UI auditing for g0vs1g.ai with a semantic
extraction pipeline. The old approach (Playwright screenshot → vision model →
guess issues) burned thousands of tokens per page and hallucinated problems
while missing real ones. Console logs caught the actual bugs (500s, 404s, 502s)
instantly. This system builds a three-layer audit pipeline: API health checks,
console/network capture, and accessibility tree extraction — all producing
structured JSON, zero screenshots.

Target pages: /dashboard, /council, /explore, /execute, /feedback, /settings
Target endpoints: health, council, execute, feedback, broker, explore

## Requirements

### REQ-1: API endpoint audit produces structured JSON
**Priority**: MUST
Layer 1 fetches each API endpoint directly (no browser) and outputs a JSON
report containing status code, response time in ms, response shape summary,
and error message (if any) for each endpoint.

### REQ-2: Console/network capture collects errors without screenshots
**Priority**: MUST
Layer 2 navigates each V2 page with Playwright listeners and captures console
errors and failed network requests as a JSON array per page. No screenshots
are taken.

### REQ-3: A11y tree produces compressed page schema
**Priority**: MUST
Layer 3 extracts the Chrome accessibility tree for each page and compresses it
to a JSON object with keys: page, headings, buttons, inputs, links, errors,
emptyStates.

### REQ-4: Single structured report from all layers
**Priority**: MUST
The pipeline combines all three layers into one JSON report object.

### REQ-5: Report fits under 500 tokens
**Priority**: MUST
The serialized report, when tokenized, is under 500 tokens of LLM context.

### REQ-6: Pipeline catches HTTP errors
**Priority**: MUST
The pipeline detects and reports 4xx and 5xx status codes from API endpoints.

### REQ-7: Pipeline completes in under 30 seconds
**Priority**: MUST
The full three-layer pipeline runs end-to-end in under 30 seconds.

### REQ-8: No screenshots or raw HTML in output
**Priority**: MUST
The pipeline output contains no screenshots, base64 image data, DOM dumps,
or raw HTML.

### REQ-9: Hardcoded endpoints with optional override
**Priority**: MUST
The endpoint and page lists are hardcoded defaults. An optional config
parameter overrides them.

### REQ-10: A11y analysis identifies UI issues
**Priority**: SHOULD
The compressed a11y schema enables detection of missing interactive elements,
broken navigation, inappropriate empty states, and accessibility problems.

## Scenarios

### SC-1: api-health-check [REQ-1]
**Given** the audit system is configured with a base URL and the default endpoint list
**When** Layer 1 fetches a healthy endpoint
**Then** the report entry contains status 200, a response time > 0ms, and a non-empty response shape

### SC-2: api-error-detection [REQ-1, REQ-6]
**Given** an API endpoint returns a 500 error
**When** Layer 1 fetches that endpoint
**Then** the report entry contains status 500 and a non-empty error message

### SC-3: console-error-capture [REQ-2, REQ-8]
**Given** a page emits console errors and has a failed network request
**When** Layer 2 navigates to the page with listeners active
**Then** the output contains the console error text and failed request URL, and no screenshot data

### SC-4: a11y-tree-compression [REQ-3]
**Given** a page with headings, buttons, and links in its accessibility tree
**When** Layer 3 extracts and compresses the tree
**Then** the output JSON contains non-empty headings, buttons, and links arrays matching the page content

### SC-5: pipeline-produces-single-report [REQ-4, REQ-8]
**Given** all three layers are configured for the default pages and endpoints
**When** the full pipeline runs
**Then** a single JSON report is produced combining all layers, containing no screenshot or raw HTML data

### SC-6: report-token-budget [REQ-5]
**Given** a completed pipeline report
**When** the report is serialized to a string
**Then** it tokenizes to under 500 tokens

### SC-7: pipeline-performance [REQ-7]
**Given** the full pipeline is configured for all default pages and endpoints
**When** the pipeline runs end-to-end
**Then** it completes in under 30 seconds

### SC-8: endpoint-config-override [REQ-9]
**Given** a custom endpoint list is provided as config
**When** the pipeline runs
**Then** only the custom endpoints are audited, not the defaults
