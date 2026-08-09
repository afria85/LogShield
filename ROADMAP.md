# LogShield Roadmap (v0.7.0 → v1.0.0)

This roadmap is intentionally conservative. LogShield prioritizes deterministic behavior, low false positives, and stable CLI contracts.

## v0.6.0 — Modern token coverage + docs accuracy

**Goal:** close high-signal real-world leak gaps without introducing noisy heuristics.

- Add modern platform tokens:
  - GitHub classic tokens (`ghp_`, `gho_`, `ghu_`, `ghs_`, `ghr_`)
  - GitHub fine-grained tokens (`github_pat_...`)
  - Slack tokens (`xox*`, `xapp-...`)
  - npm access tokens (`npm_...`)
  - PyPI API tokens (`pypi-...`)
  - SendGrid API keys (`SG.<...>.<...`)
- Add private key block redaction (PEM/OpenSSH)
- Docs: clarify coverage by mode (Default vs Strict), document the 200KB safety cap

**Compatibility:** no CLI flag changes. Default mode may redact more secrets (intended).

## v0.7.0 — Regex safety hardening (ReDoS posture, shipped)

**Goal:** make worst-case inputs predictable and bounded.

- Engine guardrails:
  - Added `MAX_LINE_LENGTH` cap (`64KB`) to limit pathological single-line regex behavior
  - Kept total input size cap (`200KB`) as the primary global safety bound
- Regex hardening:
  - Hardened the strict-mode `CREDIT_CARD` matcher to reduce separator-heavy ambiguous near-miss matching
- Tests:
  - Added adversarial-regex regression tests
  - Added boundary tests near `200KB` and `MAX_LINE_LENGTH`

**Compatibility:** new failure mode for extreme single-line inputs (explicit error + exit code 2).

## v0.8.0 — Operator ergonomics (without losing determinism, shipped)

**Goal:** improve usability in pipelines while keeping output contracts tight.

- CLI:
  - `--quiet` (suppress human report / summary; still exit codes behave)
  - Optional rule statistics in summary (lines processed, processing ms)
- Testing:
  - Add edge-case suite (unicode, mixed encodings best-effort, multi-line blocks)

**Compatibility:** output changes only when new flags are used.

## v0.8.1 — Documentation alignment (shipped)

**Goal:** align the package-facing README and website documentation with the current v0.8.x behavior.

- Clarify the documented CLI posture, flags, output behavior, and supported package surface
- Keep npm package documentation consistent with the website and changelog

**Compatibility:** documentation-only release; no CLI behavior or redaction-rule changes.

## v0.8.2 — Security boundary hardening (shipped)

**Goal:** close concrete leak paths in supported secret formats and machine-readable or diagnostic surfaces.

- Redact complete supported private-key material when a log is truncated before the closing line
- Preserve complete password-value boundaries for escaped and punctuation-containing values
- Keep caller-supplied arguments out of CLI diagnostics
- Reject unsupported multi-file invocation deterministically instead of ignoring later inputs
- Add regression coverage for text, JSON, dry-run, diagnostics, and malformed input boundaries

**Compatibility:** no new flags or JSON schema changes. `scan [file]` remains a stdin-or-one-file command.

## v0.9.0 — Packaging modernization

**Goal:** prepare for v1.0 API stability and ecosystem compatibility.

- Consider dual packaging (CJS + ESM) with explicit `exports`, but do not accidentally publish the engine as a supported JavaScript API
- Tighten distribution guarantees:
  - Verify the exact `npm pack` tarball in a clean install, not only the repository checkout
  - Exercise normal scan, `--json`, `--dry-run`, and `--fail-on-detect` from the packed CLI
  - Keep the Node.js 18/20/22 CI matrix for the published artifact
  - Keep `npm run release:check` and a high-severity `npm audit` clean result as release gates
  - Inspect the tarball allowlist before publishing
- Evaluate trusted publishing and npm provenance after the release flow is reproducible and reviewable

**Compatibility:** keep the `logshield` CLI entrypoint, existing flags, JSON schema, and exit-code contracts stable. Any CJS/ESM work must preserve the CLI-only support boundary.

## v1.0.0 — Stability line

**Goal:** lock contracts and make upgrade expectations explicit.

- Freeze CLI output contracts and exit codes as “stable”
- Publish an explicit policy for rule evolution, including semver treatment of false positives and false negatives
- Maintain a security regression corpus for truncated blocks, escaped structured values, delimiter boundaries, diagnostics, JSON output, and dry-run output
- Optional: publish a supported JS API **only if** it can match the CLI's redaction, serialization, input-limit, and output-contract guarantees

---

## Principles for all versions

- Deterministic output and explicit redaction markers
- Default mode must stay low-noise
- Any new redaction rule should ship with tests that prove:
  - no raw-secret leakage (including JSON/dry-run surfaces)
  - precedence/overlap does not corrupt structure
  - false positives are bounded
- Security fixes must add a regression case at the affected output boundary and be recorded in the changelog
- A release is not ready until its packed artifact, dependency audit, and documentation are verified together
