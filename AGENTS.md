# X-Center ID repository instructions

Universal Application Development Standards (UADS) are vendored at [UADS.md](UADS.md) and apply to every task in this repository. Read it in full before starting work; it takes precedence over conflicting defaults below. The `integrate-xcenter-id` skill is vendored at [skills/integrate-xcenter-id](skills/integrate-xcenter-id); other agent skills are installed globally in the OpenCode skills directory.

Start with [docs/INDEX.md](docs/INDEX.md), [docs/ACTIVE_TASKS.md](docs/ACTIVE_TASKS.md) and [UADS.md](UADS.md). Historical ideas are documented in the [legacy review](docs/LEGACY_REVIEW.md). Treat them as unapproved unless the user selects them.

Use `apps/dashboard` for the Expo dashboard and `services/api` for the current identity and storage services. Keep historical keys, logs, account files, exports and configuration out of new tests, logs, workflows, deployment artifacts and screenshots. Use synthetic fixtures and version-matched Expo APIs.

Apply the build start gate before local and remote builds or pushes that trigger them. Record actual checks and missing runtime evidence in the queue. Preserve the existing repository and release workflow until a migration is authorized.

Use one marketing version for web, iOS, Android and desktop. Keep the current changelog entry shared across platforms, match both package manifests and lockfiles, and increment the mobile build number independently. Platform-only entries remain available in the historical changelog.

Every desktop or native build, including a preview, must be paired with the production web and API deployment from the same source revision. Verify the signed dashboard export and stage the matching API before production cutover. Confirm the live revision and retain the prior deployment for rollback. Record a failed build or cutover and resolve it before treating the build and deployment as complete.
