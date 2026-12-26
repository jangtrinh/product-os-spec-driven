# Changelog

All notable changes to this kit are documented here. This project uses the Keep a Changelog format.

## [Unreleased]

## [2.4.1] - 2026-12-26

### Added

- Lint fails a story, qualified acceptance criterion or REQ id written in the text when nothing defines it (`S-PROSE-REF`). A spec that passed before can fail on such an id: correct it, or write an id that was dropped or belongs to another document as code. Ids recorded in an intake document stay citable, and stories and requirements are compared only once the spec has one.
- The release test suite runs every format check and its red controls in a copy without git history.

### Fixed

- A gate that is rebuilt while Minor findings are open can be approved with `--accept-minor` directly. The gate names every current receipt of the same review, and a repair that changes nothing waits for the PO instead of asking for another review.
- An agent command that ends without reading its whole prompt keeps its own exit code and output on macOS under load.
- A runner that is busy when an agent ends reports a late timeout on macOS. Before, it stopped with `kill EPERM`.
- The reference registry checks no longer depend on commits and a document that are not published, and the registry contract covers `optional_context`.
- `run`, `status` and `decide` refuse an `APPROVED` or `NOT_REQUIRED` gate file that has no matching recorded decision or runner settlement. Gates completed by a batch import before this change must be approved again.
- `decide --approve` refuses a waiting gate that already marks a Minor finding accepted; only `--accept-minor` in that command accepts one.
- A batch import leaves a stage gate waiting when its file already marks a Minor finding accepted, and keeps the decision of a stage gate that is already approved.
- `status` applies the runner's evidence check before it calls a stage settled, and its text output marks an approved gate that is not settled.
- `install-hosts` moves its own `spec-*` links to the kit folder it runs from, so a newer release installs over an older one. It still refuses links and folders it did not create.
- The security policy names the current release line, and the contributor guide lists every test suite and the modules the suites need.

## [2.4.0] - 2026-10-16

### Added

- Added three explicit scope dispositions, private promoted regression cases, PO feedback guidance, and a plain-language command table.
- Added the private kit feedback issue form and deterministic checks for promoted cases and public documentation.

### Changed

- Clarify and contract gates become STALE once after a 2.4.0 upgrade because their prompts changed.
- Clarified that Factory manifests have not been smoke-tested.

## [2.3.0] - 2026-10-15

### Added

- Established the public, source-available kit-only distribution under the PRODUCT:OS Spec Driven name.
- Added capability skill IDs and migration support for the current command surface.
- Added an explicit package allowlist for distributable kit content.
- Added the monochrome reader theme and generated brand cube.
- Added the PolyForm Noncommercial 1.0.0 license and public-content hygiene guard.

### Changed

- The public repository history begins at version 2.3.0.

## [2.2.2] - 2026-10-13

- Allowed manual review after an amendment.
- Made shipped tooling run from an installed project context.
- Published the 2.2.2 kit release.

## [2.2.1] - 2026-10-13

- Preserved earlier gate records when later-stage ledgers append.
- Treated post-gate edits as PO amendments instead of silently replacing approved work.
- Improved repair re-entry for manual review and provider failures.
- Kept configured agent commands and owner-controlled keys stable during initialization and upgrade.
- Added the product reader treatment and copy-for-AI support.
- Improved project context handling and runner next-command guidance.

## [2.2.0] - 2026-10-13

- Added safe loading of PO-prepared source and UI context.
- Kept ignored context visible instead of dropping it silently.
- Bound loaded context to stage inputs, snapshots, review bindings, and censuses.
- Added context-intake guidance and command reference material.
- Improved upgrade preservation for project-owned configuration and answers.
- Updated the kit installation command for the renamed public repository.
- Kept historical snapshots and frozen prompt declarations stable through the release.

## [2.1.0] - 2026-10-12

- Added mandatory wireframe and prototype stages to the default flow.
- Added PO gates and validation rules for wireframe and prototype outputs.
- Added offline prototype fixtures and supporting model checks.

## [2.0.2] - 2026-10-12

- Expanded the PO guide into the primary operating reference.
- Added a compact command lookup for common kit tasks.
- Clarified runner inputs, repair errors, gate-file behavior, and upgrade integrity.
- Published the 2.0.2 kit release.

## [2.0.1] - 2026-10-12

- Made the package version the single release-version source.
- Improved upgrade, configuration compatibility, reviewer-read, and continuation behavior.
- Recorded the first release-ready kit runtime baseline.

