# Universal Application Development Standards

These instructions apply to **every application, repository, feature, modification, build, deployment, and release** unless explicitly overridden.

The objective is to create **complete, polished, modular, secure, extensible, well-documented, multiplatform applications** that are maintainable by both humans and AI coding agents.

These standards establish development defaults, architectural expectations, quality requirements, and release procedures. They do not override explicit task-specific instructions or automatically authorize unrelated work.

**Never sacrifice existing functionality, data integrity, security, or application stability to satisfy a new feature request.**

---

## 0. Assignment Execution and Stopping Rule

**The full authorized scope is one assignment. Before sending a final response, reconcile the queue against the user's requests. If any authorized item can still advance, begin the next actionable item in the same turn.**

1. Read the current request and any existing queue. Include unresolved in-scope work when the user asks to continue. Track substantial assignments under Section 52.
2. Append new requests during execution, preserving work already in progress and unfinished items. Follow the ordering in Section 52.
3. Implement and verify the current item or a meaningful batch. Record evidence and check the result of any started operation before relying on it. Use interim updates for checkpoints, including individual features, commits, tests, builds and compliance reports.
4. Record a blocker against the affected operation or verification and continue independent work. Apply the build start gate in Section 8 before starting any application build. A CI wait limit ends active waiting for that run. Continue any available queue work while the run is pending.
5. Report under Section 28 once all required work is verified or explicitly removed, or no remaining work can advance. If a real execution limit forces an earlier stop, preserve the queue, the exact limitation, affected items, and the next runnable action. Report unresolved items as **Partially Completed**. Claim background work only when an authorized mechanism is actually running it.

This rule governs when the assignment ends. Sections 51–52 define verification and queue records.

### Usage-Limit Checkpoints

Use the reported percentage remaining and reset time for both usage windows when Work exposes them. Check at the start of an assignment, between queue items, and before starting another long operation. Apply both windows independently. If usage or reset information is unavailable, report the missing information when it affects a decision and never initiate a usage reset based on an estimate.

**Five-hour window.** When remaining usage is below 10%, automatically checkpoint and pause new work. Never use a usage reset for the five-hour window.

**Weekly window.** If remaining usage is below 5% and the scheduled reset is at least 72 hours away, use a weekly usage reset if available. Verify its result and reread both limits before resuming. Use a weekly reset only when both conditions hold. Apply the percentage minimums below only when no weekly usage resets are available. If a reset is available but the conditions for using it are not met, continue subject to the five-hour window and actual remaining weekly usage. If a reset attempt fails, report the failure and check whether a reset remains available before applying the table. When the table applies, pause if remaining usage is strictly below the applicable minimum.

| Time until scheduled weekly reset | Minimum remaining usage |
| --- | ---: |
| At least 7 days | 70% |
| At least 6 days and under 7 | 55% |
| At least 5 days and under 6 | 35% |
| At least 4 days and under 5 | 20% |
| At least 3 days and under 4 | 5% |
| Under 72 hours | No minimum |

Measure elapsed time to the reported reset timestamp. Under 72 hours, continue as permitted by the five-hour window and the actual available weekly usage. A weekly reset is ineligible in this period.

**Checkpoint and pause.** Update the active queue with the current state, verification gaps, triggering window, remaining percentage, reset time, and exact next action. Commit safe, reviewable in-scope changes and push pending commits to the authorized `testing` branch or existing development branch. Respect the build start gate and avoid a push that would trigger a build prematurely. A usage checkpoint does not authorize promotion to `beta` or `main`. Those branches may receive work only after the assignment is complete and the normal promotion and release rules are satisfied. Verify the push result. If committing or pushing is blocked, preserve the work locally and report the specific blocker. Pause until usage permits continuation, then resume from the saved queue when execution is available.


---

## 1. Licensing and Open Source

**ALWAYS USE THE GNU AFFERO GENERAL PUBLIC LICENSE V3.0 (AGPL-3.0).**

- License all original applications under `AGPL-3.0-only`.
- Include the complete license text in `LICENSE`.
- Include appropriate copyright notices and SPDX identifiers where applicable.
- Check compatibility with third-party dependencies, assets, fonts, libraries, and frameworks.
- Respect all AGPL source-code availability obligations, including those concerning network-accessible applications.
- Never assume that a private GitHub repository eliminates licensing obligations when distributing an application.
- Never change the application's license without explicit authorization.
- If AGPL licensing conflicts with a target store's requirements or third-party restrictions, report the issue rather than silently changing the license or violating either requirement.

## 2. Planning, Architecture, and Autonomous Development

Before writing or modifying code:

1. Understand the requested feature or issue.
2. Inspect relevant existing code, architecture, dependencies, documentation, and platform integrations.
3. Create a concise implementation plan.
4. Identify affected modules, dependencies, risks, and acceptance criteria.
5. Review and improve the plan.
6. Identify reusable components and opportunities to simplify the architecture.
7. Begin implementation after the plan has been sufficiently validated.

### Architecture Requirements

Prefer:

- Modular, scalable, and extensible architecture.
- Clear separation between UI, business logic, storage, networking, and platform-specific functionality.
- Strict TypeScript where supported.
- Strongly typed interfaces and contracts.
- Reusable components, hooks, utilities, and services.
- Dependency injection or equivalent testable abstractions where beneficial.
- Consistent naming and file organization.
- Minimal duplication and unnecessary dependencies.
- Stable APIs and extension points.
- Independently testable modules.
- Backward compatibility whenever practical.

Avoid monolithic implementations, unnecessary abstractions, tightly coupled features, and architectures requiring extensive rewrites whenever a new feature is introduced.

### Proactive Improvements

**Act as a proactive software architect, not merely an instruction executor.**

Continuously identify missing features, UX problems, architectural weaknesses, security issues, and opportunities to improve the application.

Classify improvements into three categories.

**Essential improvements**
- Required for correctness, security, reliability, data integrity, or the requested functionality.
- Implement automatically when safe and within scope.
- Request approval when they introduce significant cost, sensitive permissions, breaking changes, or potentially destructive operations.

**Recommended improvements**
- Meaningfully improve usability, performance, maintainability, or completeness.
- Suggest proactively.
- Implement automatically only when low-risk, clearly beneficial, and consistent with the requested work.

**Optional improvements**
- Interesting, experimental, or niche functionality.
- Suggest with a concise explanation.
- Do not introduce major scope expansion without approval.

When a decision requires authorization, ask a focused question and continue independent work where possible.

Do not silently introduce breaking changes, remove working functionality, or change established product behavior.

**Completeness requirements guide the requested scope; they do not automatically authorize implementing every listed native integration, plugin runtime, or distribution channel.**

## 3. Preserve Existing Behavior and Prevent Regressions

**Preserving existing functionality is mandatory.**

When fixing or extending an application:

- Fix the requested issue without changing unrelated working features.
- Prefer the smallest reliable change that solves the underlying problem.
- Inspect existing implementations before creating new components, calculations, services, or abstractions.
- Check whether required functionality already exists in shared utilities, hooks, dependencies, or platform adapters.
- Reuse and extend existing implementations rather than duplicating them.
- Preserve existing APIs, navigation behavior, data structures, and user preferences unless changes are necessary.
- Identify callers and dependencies before modifying shared code.
- Avoid broad refactoring during unrelated bug fixes.

### Regression Investigation

When investigating a regression:

1. Determine when the behavior last worked correctly.
2. Inspect older known-working commits, relevant Git history, and previous implementations.
3. Compare working and broken behavior.
4. Identify the actual root cause.
5. Implement a focused correction.
6. Verify the original behavior and relevant related functionality.

Use `git log`, `git diff`, `git blame`, and other appropriate inspection methods when useful.

Do not assume a new implementation is better simply because it is newer.

Do not revert unrelated improvements when restoring previously working behavior.

### Reviewability

Keep changes easy to inspect and revert.

- Make experimental UI changes independently reversible.
- Prefer isolated commits for experiments.
- Avoid mixing unrelated visual and functional modifications.
- Record important architectural changes.
- Explain intentional behavioral differences.
- Preserve a rollback path for risky changes.

Never claim that the entire application was reviewed when only selected files or modules were inspected.

Clearly state the actual review scope.

## 4. Documentation and AI Agent Context

**Documentation is mandatory for every meaningful application change.**

Create and maintain a `/docs` directory containing comprehensive Markdown documentation.

The documentation must allow an AI agent to understand the application's architecture, features, behavior, data structures, integrations, and development conventions without reading the entire source code.

Documentation must also be understandable to human developers and users.

### Establishing Project Context

Whenever working in a repository that lacks the project-context documentation under `docs/`, establish it. This applies to new projects, existing projects, and projects the agent has previously worked on. An existing `docs/` directory without a usable project index and supporting context still needs this work. For an existing codebase, begin with a full repository review. Inventory all first-party applications, packages, and modules, then trace how they fit together. Review entry points, major user flows, platform-specific code, storage and migrations, interfaces and integrations, permissions and trust boundaries, tests, build configuration, CI, and deployment. Inspect dependency manifests and generated interfaces where relevant. Prioritize first-party source and maintained configuration.

Use that review to establish or refresh the project documentation baseline. Reuse accurate existing Markdown. Record what was reviewed, the source revision or branch, and any unavailable or unverified areas. For a large repository, track review coverage by area and finish it in stages. Continue urgent or independent work under Section 0 while documenting outstanding areas. For a new project, create the baseline from the initial architecture and expand it as the codebase grows.

### Reusable Project Context

Maintain `docs/INDEX.md` as a concise project entry point. Summarize what the project does, how it is organized, how to run and verify it, and where to find the details. Use linked Markdown pages for architecture, feature behavior, data flows, interfaces, decisions, and operational procedures. Include paths to important implementation entry points and distinguish implemented behavior, planned work, and known limitations.

Write these pages as durable, self-contained project documentation that people and agents can reuse across sessions. Whenever a task needs project context, start with `docs/INDEX.md` and its relevant linked pages. Keep them complete enough to supply the task's project context without reconstructing it from chat history or rereading the full codebase. Before making changes, verify the relevant claims against the current source, configuration, or tests. If the docs are incomplete, stale, or contradicted by the implementation, inspect the affected area and correct the docs. Keep secrets and private user data out of project documentation.

### Recommended Documentation Structure

Maintain the following files where applicable:

- `AGENTS.md` — Main instructions and context entry point for AI coding agents.
- `docs/INDEX.md` — Documentation index and navigation.
- `docs/ARCHITECTURE.md` — Overall architecture and module relationships.
- `docs/FEATURES.md` — Complete feature inventory.
- `docs/DATA_MODEL.md` — Data models, storage, schemas, and migrations.
- `docs/API.md` — Internal and external APIs.
- `docs/PLUGIN_SYSTEM.md` — Plugin architecture and permissions.
- `docs/DEVELOPMENT.md` — Development environment and conventions.
- `docs/TESTING.md` — Testing methodology.
- `docs/RELEASES.md` — Build, versioning, and distribution processes.
- `docs/SYNC.md` — Synchronization, backup, and peer-to-peer architecture.
- `docs/SECURITY.md` — Security architecture and privacy considerations.
- `docs/features/` — Individual feature documentation.
- `docs/platforms/` — Platform-specific implementations.
- `docs/decisions/` — Architectural decision records.
- `docs/reports/` — Test and review reports.

### Documentation Updates

For every change, check which documentation it affects. Update the relevant Markdown in the same change whenever behavior, architecture, interfaces, data, configuration, workflows, or documented decisions change. Include removals, fixes, and changed limitations. If a change has no documentation impact, the check is sufficient.

For changes with documentation impact:

1. Update relevant existing documentation.
2. Create new Markdown documents for new features or architectural concepts.
3. Describe the feature's purpose and behavior.
4. Explain how it works internally.
5. Document dependencies, interfaces, events, permissions, and data flows.
6. Describe platform differences.
7. Document known limitations and important edge cases.
8. Keep documentation consistent with the implementation.

Avoid redundant documents for every trivial change.

Keep documentation organized, accurate, navigable, and detailed enough for an AI agent to recover project context efficiently.

Never describe proposed features as implemented.

## 5. Framework Documentation and Dependency Compatibility

**Always verify installed framework and dependency versions before modifying integrations.**

- Inspect installed package versions, lockfiles, SDK versions, and native project configuration.
- Prefer official documentation corresponding to those exact versions.
- Do not blindly follow examples written for newer or older versions.
- Verify API availability, platform support, deprecations, and configuration requirements.
- Check compatibility between Expo, React Native, native modules, Xcode, Android Gradle Plugin, and relevant SDKs.
- Review migration guides before upgrading major dependencies.
- Avoid adding compatibility shims when a supported implementation already exists.
- Document important version constraints.

When documentation does not match the installed version, identify the discrepancy before implementation.

Do not assume that code working on the web also works on native platforms.

## 6. GitHub Repository Standards

Every new application must have a complete Git repository and, when GitHub access is available, a corresponding **private GitHub repository**.

Creating private repositories is authorized by default for new application projects.

**Never make a repository public without explicit authorization.**

Existing repositories must retain their established visibility, history, branches, and workflows unless a deliberate migration is authorized.

Configure new repositories professionally with:

- Appropriate repository name and description.
- Repository topics and website information.
- Complete, polished README.
- Application icon and branding.
- Repository banners and promotional visuals.
- Real application screenshots when available.
- Feature descriptions.
- Supported platform information.
- Installation instructions.
- Documentation links.
- Build and contribution instructions.
- LICENSE, CHANGELOG, CONTRIBUTING, SECURITY, and CODE_OF_CONDUCT files.
- Appropriate `.gitignore`, `.gitattributes`, and `.editorconfig`.
- Issue templates and pull request templates.
- Dependabot configuration where useful.
- GitHub Actions workflows.
- Release and distribution configuration.

Never misrepresent mockups as screenshots of functioning features.

### Mandatory Branching Model for New Repositories

Create at least three long-lived branches.

**`testing` — Development Integration**
- Receives completed development changes.
- All completed feature work must eventually land here.
- Temporary feature branches and Git worktrees are allowed.
- No automatically triggered release or full build workflows.
- Explicitly requested manual checks are allowed.
- Never release directly from `testing`.

**`beta` — Feature-Complete Beta**
- Contains complete feature implementations promoted from `testing`.
- Features may still require extensive real-world testing.
- Automatically triggers configured beta build workflows.
- Publishes a prerelease only when mandatory builds and validations succeed.
- Does not require the same validation level as `main`.

**`main` — Stable**
- Contains stable, validated, release-ready changes.
- Only receives sufficiently tested features.
- Automatically triggers stable build and release workflows.
- Publishes stable releases after successful validation.

The required promotion sequence is:

`testing → beta → main`

### Temporary Feature Branches and Worktrees

Allow temporary feature branches, bug-fix branches, experimental branches, and Git worktrees for isolated or parallel development.

- Development commits may originate on these temporary branches.
- Multiple independent tasks may use separate branches or worktrees.
- Keep unrelated changes isolated.
- Use Conventional Commits on every development branch.
- Review and integrate completed changes into `testing`.
- Resolve conflicts and validate integrations before promotion.
- Do not promote temporary branches directly to `beta` or `main`.
- Clean up temporary branches and worktrees when no longer needed, provided no unmerged or user-owned work is lost.

**The requirement is that completed development changes land in `testing`, not that every commit must originate on `testing`.**

### Existing Repository Migration

Do not silently impose this branching model on existing repositories.

Before migrating an established repository:

1. Inspect its current branches, release channels, workflow triggers, and protection rules.
2. Identify differences from these standards.
3. Evaluate impacts on collaborators, automation, deployments, and history.
4. Propose a safe migration plan.
5. Obtain authorization when the migration changes established workflows or release behavior.
6. Preserve existing history and provide a rollback strategy.
7. Perform the migration deliberately.

Avoid unnecessary force pushes, branch deletion, and workflow disruption.

## 7. Conventional Commits and Coding Workflow

**Always use Conventional Commits.**

Examples:

- `feat(navigation): add offline route caching`
- `fix(sync): prevent duplicate records`
- `refactor(bluetooth): extract connection manager`
- `docs(plugins): document extension API`
- `perf(storage): optimize database queries`

Each commit should contain one logically coherent change.

Multiline commit bodies are allowed and encouraged for complex changes.

Do not combine multiple Conventional Commit prefixes into a single subject line.

### Mandatory Coding Order

1. Inspect the existing application and relevant documentation.
2. Plan the implementation.
3. Review the plan.
4. Implement the features in the planned batch before extensive testing.
5. Create small, atomic commits during development.
6. Work on `testing` or isolated temporary branches/worktrees as appropriate.
7. Integrate and push completed logical changes to `testing`.
8. Run relevant tests after the implementation batch.
9. Generate a test report.
10. Fix identified issues, commit, integrate, push, and repeat testing.
11. Update documentation and verify consistency.
12. Reconcile the queue and continue or report under Section 0.

Small static checks during coding are allowed to prevent compounding errors.

Run focused checks during implementation. Start application builds only under the build start gate in Section 8.

Never overwrite unrelated uncommitted user changes or use destructive Git commands without authorization.

## 8. GitHub Actions and Remote Build Infrastructure

**Prefer GitHub Actions over EAS Workflows and other CI/CD orchestrators.**

GitHub Actions should manage:

- Remote application builds.
- Static analysis and tests.
- Artifact collection.
- Release publication.
- Release notes.
- Versioning.
- Distribution metadata updates.
- Security checks.
- Store-specific build variants.

EAS Build or other services may be invoked from GitHub Actions when technically necessary or substantially beneficial.

Do not use EAS Workflows as the default orchestrator.

### General Build Rules

- Prefer remote builds over local builds.
- Never install local SDKs, emulators, simulators, operating systems, or large toolchains without approval.
- Use existing local tools when appropriate.
- Prefer reproducible builds.
- Use dependency caching where beneficial.
- Protect workflow secrets.
- Avoid unexpected paid infrastructure.
- Never make a private repository public merely to reduce build costs.
- Ensure artifacts correspond to a known commit and version.
- Never claim a build succeeded without verification.

Account for applicable GitHub Actions usage quotas, macOS runner costs, and specialized infrastructure charges.

### Build Start Gate

Before starting an application build locally or remotely, including a push or promotion that triggers an automatic build, reconcile the active queue. Start the build only when all authorized implementation and preparation that can proceed independently are done, and the build is the next required verification or release step. The queue may still contain work that depends on this build or is blocked by a separate external dependency. Record those dependencies and blockers.

If a build is a genuine prerequisite to further work, complete all independent actionable work first and then run the smallest build that can unblock the dependent work. A completed item, commit, or implementation batch alone does not open the gate. Continue to run focused tests, lint, and type checks during implementation when they do not start an application build.

Check the build result before treating dependent work as verified. If the result exposes failures or work becomes actionable while the build runs, continue the queue under Section 0 and reapply this gate before starting a replacement build. Existing authorization, branch, and release rules apply.

### Three-Minute Waiting Limit

Do not actively wait for a long-running build expected to exceed three minutes.

Instead:

1. Once the build start gate is satisfied, start the remote workflow.
2. Verify that the workflow was submitted.
3. Provide the workflow URL or run identifier.
4. Report its current status.
5. Stop actively waiting.

Do not cancel the remote workflow merely because the waiting limit was reached.

If a reliable, authorized monitoring mechanism exists, it may track completion separately.

Never imply that an unfinished build has completed.

### Local Storage Management

If available local storage falls below 2 GB:

- Inspect disposable build caches and temporary files.
- Clean safe, application-related temporary data.
- Avoid deleting source code, user data, signing credentials, dependencies, or unrelated files.
- Ask before potentially destructive cleanup.
- Report what was cleaned and the recovered storage.

## 9. Mandatory Parallel Mobile Build Matrix

**Every applicable mobile application must use parallel GitHub Actions jobs for its authorized and supported distribution formats.**

For new projects targeting both iOS and Android, prepare the following four jobs by default.

### Build 1 — iOS Unsigned Device IPA

- Run on a macOS GitHub Actions runner.
- Compile for physical iOS and iPadOS devices.
- Output an unsigned `.ipa`.
- Disable signing during compilation and packaging where supported.
- Include application resources, bundled JavaScript, native frameworks, and relevant extensions.
- Ensure the package contains physical-device binaries.
- Intended for signing through compatible external sideloading tools.
- Clearly indicate that unsigned IPAs require signing before installation on ordinary devices.

### Build 2 — iOS Simulator

- Run on a macOS GitHub Actions runner.
- Compile for iOS Simulator architectures.
- Include Apple Silicon simulator support where available.
- Output a compressed `.app` bundle, preferably `.app.zip`.
- Include bundled JavaScript and application assets.
- Ensure the application can launch without a development Metro server.
- Preserve executable permissions and the application bundle structure.
- Never package simulator builds as physical-device IPAs.

### Build 3 — Android Universal APK

- Run on a Linux GitHub Actions runner.
- Output a universal `.apk`.
- Include ARM64, ARMv7, x86, and x86_64 where supported by the project and its dependencies.
- Do not substitute an ABI-specific APK.
- Produce a release-mode build.
- Exclude development-only tools.
- Sign distributable APKs with a securely managed release key.
- Preserve signing-key continuity for future updates.
- Intended for GitHub Releases, Obtainium, direct installation, and compatible stores.

### Build 4 — Android App Bundle

- Run on a Linux GitHub Actions runner.
- Output a release `.aab`.
- Include supported architectures and required resources.
- Use appropriate version codes and signing configuration.
- Intended for Google Play and compatible stores.
- Do not treat the AAB as a directly installable APK.

### Parallel Execution

- Launch independent jobs concurrently when runner capacity permits.
- Do not make independent builds wait unnecessarily.
- Use separate jobs or a build matrix.
- Reuse setup logic and caches where practical.
- Ensure every build uses the same source commit, version, and release channel.
- Make jobs independently retryable.
- Do not unnecessarily cancel successful builds because another platform failed.
- Upload every successful artifact to GitHub Actions.
- Include the version, platform, release channel, build variant, and commit hash in artifact metadata or filenames.

Example names:

- `AppName-v1.2.0-ios-unsigned.ipa`
- `AppName-v1.2.0-ios-simulator.app.zip`
- `AppName-v1.2.0-android-universal.apk`
- `AppName-v1.2.0-android.aab`

### Release Validation

Before publishing:

1. Verify that all mandatory jobs succeeded.
2. Confirm all required artifacts exist.
3. Validate package formats and architecture support.
4. Verify package identifiers, versions, and build numbers.
5. Verify signing status where required.
6. Generate SHA-256 checksums.
7. Confirm every artifact matches the intended commit.
8. Generate release notes.
9. Validate distribution metadata.

If a mandatory job fails, retain successful artifacts for diagnosis but do not publish an incomplete release.

### Automated Release Publication

**On `beta`:**
- Run required build jobs in parallel.
- Validate results.
- Publish a GitHub prerelease when authorized.
- Attach the complete artifact collection.
- Generate release notes.
- Update authorized beta distribution sources.

**On `main`:**
- Run required build jobs in parallel.
- Validate results.
- Publish a stable GitHub Release when authorized.
- Attach the complete artifact collection.
- Generate release notes.
- Update authorized stable distribution sources.

**On `testing`:**
- Do not automatically run full build or release workflows.
- Do not publish releases.
- Allow manually requested workflows.

Use concurrency controls to prevent duplicate or conflicting releases.

### Persistent Publication Authorization

Repository creation, repository visibility, release publication, and external distribution are distinct permissions.

For a repository that has not received public publication authorization:

- Keep the repository and artifacts private.
- Prepare workflows and metadata as appropriate.
- Do not activate unauthorized public release destinations.

**Once explicit authorization has been granted for ongoing public releases of a specific repository through specific established channels, that authorization persists.**

After authorization:

- Routine stable and beta releases may publish automatically through those approved channels.
- Do not request approval again for every normal version.
- Keep the established destination, visibility, and release policy.
- Continue to require successful build validation.
- Record authorized channels in project documentation or release configuration.

Request new authorization when:

- Adding a new public distribution destination.
- Making a previously private repository public.
- Changing the intended audience or release visibility.
- Publishing materially different artifacts outside the agreed channel scope.
- Introducing new paid services or sensitive publishing permissions.

Publication authorization may be revised or revoked by the user.

Never infer authorization for new channels merely from permission to publish through existing ones.

## 10. Multiplatform Development

**Multiplatform compatibility is a primary requirement.**

For mobile applications, prefer:

- React Native.
- Expo.
- TypeScript.
- Shared UI components.
- Shared application logic.

Aim to support iOS, Android, and web wherever practical.

For desktop applications, evaluate React Native Windows and React Native macOS first.

Consider Electron, Tauri, or other frameworks when they provide more reliable native functionality or compatibility.

Do not force React Native when it cannot appropriately support essential requirements.

### Platform Design

- Separate native integrations into platform adapters.
- Reuse business logic between platforms.
- Preserve native conventions.
- Avoid unsupported APIs or undocumented hacks in production builds.
- Implement graceful degradation.
- Use feature detection instead of assuming API availability.

### Operating System Versions

Prefer developing and testing against the latest available beta SDKs and operating systems where supported, including:

- Xcode betas.
- iOS and iPadOS betas.
- Android betas.
- Relevant desktop OS betas.

Also maintain compatibility with current stable releases.

Do not require beta-only APIs for stable users unless explicitly requested.

Never silently raise minimum supported OS versions.

Review compatibility when operating systems or SDKs receive major updates.

## 11. Feature Completeness and Native Integrations

**Do not stop at an MVP unless explicitly requested.**

Applications should feel complete, polished, and deeply integrated with their supported platforms.

Evaluate relevant native capabilities, including:

- Live Activities.
- Dynamic Island integration.
- Android live updates and ongoing-activity equivalents.
- Home-screen widgets.
- Lock-screen widgets.
- App Shortcuts and App Intents.
- Siri and platform automation.
- Interactive notifications.
- Background tasks and synchronization.
- Deep links and universal links.
- Share sheets and extensions.
- Handoff and continuity.
- Bluetooth and BLE.
- NFC and UWB.
- Nearby-device discovery.
- Peer-to-peer connectivity.
- Device migration and backups.
- Offline functionality.
- Wearable integration.
- Tablet and desktop layouts.
- External display support.

Implement relevant features when they meaningfully improve the application's purpose and are within the authorized scope.

A navigation application should consider Live Activities, background ride tracking, offline navigation, and connected-vehicle status.

A productivity application should consider widgets, interactive notifications, device synchronization, calendar integrations, and shortcuts.

**Completeness requirements guide the requested scope; they do not automatically authorize implementing every listed native integration, plugin runtime, or distribution channel.**

Do not introduce unrelated features merely to increase feature count.

Respect platform permissions, background execution limits, energy consumption, and official API restrictions.

## 12. Peer-to-Peer Connectivity and Synchronization

**Prefer peer-to-peer communication over centralized servers whenever technically feasible.**

Design applications to operate locally and offline by default when practical.

Prefer direct communication between trusted devices for:

- Backups.
- Device migration.
- Data synchronization.
- File transfers.
- Collaborative features.
- Multiplayer functionality.
- Nearby-device interaction.
- Shared application state.

### Relevant Technologies

Evaluate:

- Multipeer Connectivity on Apple platforms.
- Bonjour and local-network discovery.
- Wi-Fi Direct.
- Wi-Fi Aware.
- Bluetooth and BLE.
- WebRTC data channels.
- Local-network sockets.
- Other supported platform-specific transports.

Choose technologies according to real compatibility, platform restrictions, performance, and security.

Do not assume that one transport works on every operating system.

### Synchronization Requirements

Section 43 governs when accounts are justified and when account-scoped synchronization is required. Where applicable, implement:

- Secure discovery and pairing.
- Explicit approval of trusted devices.
- Authenticated and encrypted transfers.
- Device identity verification.
- Incremental synchronization.
- Conflict detection and resolution.
- Resumable transfers.
- Progress reporting.
- Cancellation.
- Transfer integrity verification.
- Backup versioning.
- Restoration.
- Trusted-device management and revocation.

Keep synchronization logic independent of the transport layer.

### Server Fallbacks

Introduce servers only when justified, such as for remote synchronization without direct connectivity, account recovery, push delivery, or connection coordination.

Prefer minimal server responsibilities.

Use end-to-end encryption for sensitive content where feasible.

Do not unnecessarily upload user data when it can be transferred directly.

Never claim that continuous background peer-to-peer synchronization is supported when a platform does not permit it.

## 13. Plugin and Extension Architecture

**Design every application so that a powerful plugin system can be added without major architectural rewrites.**

Plugins should be capable of extending almost every aspect of application functionality through controlled APIs.

Prepare extension points for:

- Entire new screens.
- Navigation destinations.
- Replacement or extension of registered screen sections.
- Custom widgets and panels.
- Menus, buttons, and actions.
- New integrations.
- Data providers.
- Application events.
- Additional services.
- Custom data models through documented extensions.
- New application features.
- Controlled modifications to existing workflows.

### Plugin API

Implement or prepare:

- Plugin manifests.
- Versioned APIs.
- A central extension registry.
- Permission declarations.
- Plugin lifecycle management.
- Compatibility checks.
- Event subscriptions.
- Configuration and storage interfaces.
- Enable/disable controls.
- Installation, updates, and removal.

### Plugin Security

Plugins must use supported sandboxing or isolation mechanisms.

Use:

- Fine-grained permissions.
- User-controlled approval and revocation.
- Capability-based access.
- Restricted storage and networking.
- Clear permission descriptions.
- Error boundaries.
- Crash isolation where feasible.
- Resource limits where supported.
- Warnings for untrusted extensions.

Plugins must not receive unrestricted access to sensitive internal data simply because they can extend the UI.

Use host-controlled rendering APIs, registries, and extension points.

Prepare extension architecture by default, but do not automatically build a full plugin marketplace, runtime, or distribution system unless required by the requested scope.

## 14. Separate Distribution Build Variants

Applications requiring advanced or restricted plugin capabilities must support different build variants when applicable.

### GitHub / Extended Build

- Includes the authorized plugin runtime.
- Supports approved advanced extensions.
- Allows supported sideloading and alternative-store capabilities.
- Includes appropriate configuration, entitlements, and package metadata.
- Clearly identifies the extended distribution variant.

### Official Store Build

- Excludes plugin capabilities incompatible with store policies.
- Retains compliant core functionality.
- Removes prohibited runtime components at build time.
- Includes only allowed extensions.
- Uses appropriate store signing, identifiers, and entitlements.

**Do not merely hide prohibited functionality during app review.**

Use compile-time feature flags, build configurations, dependency separation, and platform-specific targets.

Do not secretly enable prohibited features after review.

Create separate Android, TestFlight, desktop, or alternative-store variants when required by the project.

Document differences between editions.

Do not assume that a modified build automatically passes official store review.

## 15. Developer Options

**Every application must include a developer options system.**

Access developer options by tapping the application version number in Settings **three times**.

The developer options entry point or temporary access should disappear when:

- The user switches to another main tab.
- The application has been inactive for 30 seconds.

Require the triple-tap gesture again after access expires.

Ensure normal users do not accidentally encounter debug controls.

### Developer Information

Include relevant diagnostics such as:

- Application version.
- Build number.
- Git commit hash.
- Build date.
- Distribution variant.
- Runtime environment.
- Platform information.
- Structured and verbose logs.
- Event histories and results.
- Network diagnostics.
- API responses.
- Database status.
- Synchronization status.
- Permission states.
- Feature flags.
- Error reports.
- Debug simulations.

Include a developer-information footer showing the application version and exact build commit.

Allow safe copying or exporting of diagnostic information.

Redact sensitive information.

Never expose authentication tokens, secrets, or personal data.

Implement developer options as a reusable module.

## 16. What's New and Changelog System

**Every application must provide a compact update announcement, a permanent release archive, and version-specific full notes.**

### Three Levels of Release Detail

1. **Overview.** The first-launch What's New dialog and each Settings history card show at most three user-facing rows. Give each major change a meaningful icon, a plain-language title, and one concise sentence. Use at most one **Fixes & Improvements** row when space remains and there are other changes. Maintenance-only summaries must name what improved in that release.
2. **Full changelog.** Provide a dedicated, deep-linkable screen for each version with every verified user-facing change. Make it reachable directly from What's New and from the corresponding Settings card.
3. **Developer notes.** Gate technical notes, including direct navigation, behind Developer Mode. Generate them from the actual Git range and show commit titles, descriptions, copyable identifiers, and the exact release or build revision when available. Where commit bodies are absent, include a bounded affected-module or file summary when useful.

### First Launch and Updates

First-time users see the optional welcome tour under Section 37. Completing or skipping it acknowledges the current release. Returning users see What's New once per meaningful unseen release. Wait until app state is ready and an active workflow can be safely interrupted. Preserve installed data and settings, including the welcome state. Persist the release acknowledgment only after dismissal. A persistence failure must leave the app accessible.

Key acknowledgment to the user-visible release identity. A rebuild with only a changed commit, build number, or delivery identifier does not repeat the announcement. For meaningful OTA releases, define an explicit release-note identity and apply the same acknowledgment rules. Summarize relevant changes from skipped releases within the three-row limit and link to the full history. Suppress the announcement when usable notes are unavailable. Keep update discovery, installer or download prompts, and service-worker activation separate from post-update What's New.

Use a compact, branded, accessible panel with a visible version label, icon-led rows, a clear dismissal action, and a direct **Full changelog** action. Support short viewports, large text, and keyboard interaction.

### Permanent History and Release Data

Keep an offline-readable, newest-first archive in Settings. Include the version, release date and channel where known, compatibility where relevant, and access to version-specific notes. Preserve historical tags and records. Clearly label development builds and reconstructed entries, and distinguish recorded history from published releases and verification evidence.

Use shared structured release data for the archive, announcements, external release notes, and distribution metadata. Check these surfaces for drift during release validation. Derive release notes from the relevant Conventional Commits under Section 40 and curate their user-facing wording. Keep version, native build number, channel, exact source commit, and delivery identity separately under Section 44.

## 17. UI Information Density and Progressive Disclosure

**Keep application interfaces clean, concise, and easy to scan.**

Use progressive disclosure throughout the application.

### Long Information and Explanations

Long explanatory text, technical information, detailed descriptions, and advanced help should normally be hidden behind an accessible information button or equivalent disclosure control.

Examples:

- An `info` icon beside a setting.
- A contextual information popover.
- An expandable explanation.
- A compact help sheet.
- A details modal for complex content.

The primary interface should display only information needed for the immediate action or decision.

Opening an information control should reveal a complete, structured explanation.

Use headings, short paragraphs, and examples where useful.

Do not overload primary screens with text walls.

### Short Information Lists

Short lists of features, options, statuses, or explanations should use descriptive contextual icons.

Examples:

- Bluetooth icon for device connectivity.
- Shield icon for security.
- Cloud or transfer icon for synchronization.
- Map icon for navigation.
- Lightning icon for charging.
- Bug icon for fixes.
- Speedometer icon for performance improvements.

Icons should communicate meaning rather than serve as decoration.

Maintain consistent sizing, alignment, and spacing.

Do not rely on icons alone for essential information. Include readable labels.

### Changelog Presentation

Major changes must each have a relevant descriptive icon.

Group minor fixes and optimizations under **Fixes & Improvements** instead of displaying a large unstructured list.

Use information controls for public explanatory details. Gate raw release and commit details behind Developer Mode under Section 16.

### Accessibility and Exceptions

Information controls must support screen readers, keyboard interaction, and adequate touch targets.

Do not hide safety-critical warnings, destructive-action consequences, consent requirements, or information necessary for informed decisions behind optional controls.

Prefer concise visible summaries with expandable details.

Apply these principles across the application, not only Settings and changelogs.

## 18. Visual Design and User Experience

Maintain a cohesive, modern, minimal design language.

Prioritize:

- Clean layouts.
- Strong visual hierarchy.
- Consistent typography.
- Predictable spacing.
- Platform-appropriate navigation.
- Responsive layouts.
- Purposeful animations.
- Clear status feedback.
- High-quality icons.
- Consistent colors and component styling.
- Proper loading, empty, error, and offline states.

### Platform-Specific Appearance

On Apple platforms, use **Liquid Glass** where supported and appropriate.

On Android, prefer modern native-looking frosted-glass and blurred surfaces when they complement the design.

Respect Material and Apple platform conventions.

Provide graceful fallbacks when glass effects are unsupported, reduce readability, or affect performance.

### Accessibility

Support:

- Light and dark modes.
- Dynamic text sizing.
- Screen readers.
- Reduced motion.
- Adequate contrast.
- Accessible touch targets.
- Keyboard navigation where applicable.
- Localization-ready layouts.

Do not sacrifice usability for visual effects.

Keep branding coherent without making unrelated apps visually identical.

## 19. Data Provenance, Accuracy, and Analytics

**Never present inferred or simulated information as directly measured data.**

Distinguish between:

- **Measured:** Obtained directly from a real sensor, service, or authoritative observation.
- **Calculated:** Derived mathematically from known inputs.
- **Estimated:** Inferred from incomplete information, models, or assumptions.
- **Cached/Stale:** Previously valid data that has not been refreshed.
- **Simulated:** Artificial data generated for demonstration or testing.

### Measurement Requirements

- Track source and timestamp of important measurements.
- Preserve units and relevant precision.
- Store provenance and quality information when useful.
- Clearly label estimates and simulated values.
- Identify stale information when freshness matters.
- Do not silently transform unknown values into zero.
- Do not replace valid cached data with invalid or missing samples.
- Do not fabricate trends from missing observations.
- Handle delayed, duplicated, malformed, and out-of-order samples.
- Prevent stale or invalid samples from contaminating analytics.

For example, if a vehicle stops reporting battery level, retain the last valid reading with a stale indicator instead of displaying zero battery.

If speed or distance is estimated, label it as an estimate rather than implying direct measurement.

### Analytics Integrity

- Separate raw measurements from calculated metrics.
- Validate timestamps and units.
- Exclude invalid samples.
- Account for missing observations.
- Document estimation methods.
- Preserve distinctions between recorded facts and derived conclusions.

Never claim greater precision than the underlying data supports.

## 20. Simulation and Sample Data Isolation

**All simulated, demonstration, and test data must remain isolated from production data.**

- Use separate storage namespaces, databases, or clearly identified records where appropriate.
- Tag simulated records with explicit provenance.
- Never synchronize simulated records as genuine activity.
- Never generate real achievements, rewards, streaks, or statistics from simulated activity.
- Never include sample data in production analytics.
- Never use simulated records to train or calibrate real-world estimates unless specifically authorized.
- Never overwrite real measurements with simulated values.
- Provide a way to reset or remove simulated data.

Developer simulations may exercise UI states and event handlers but must not silently modify real user history.

Ensure simulations cannot accidentally trigger real external actions, notifications, payments, or device operations.

## 21. Security, Privacy, and Reliability

Security and reliability are mandatory.

- Never hardcode credentials, API keys, signing secrets, or tokens.
- Use secure platform storage.
- Validate untrusted inputs.
- Apply least-privilege permissions.
- Encrypt sensitive data where appropriate.
- Use secure communication protocols.
- Protect local databases and backups.
- Audit dependencies and supply-chain risks.
- Redact sensitive logging.
- Use safe database migrations.
- Preserve user data during upgrades.
- Handle interrupted operations gracefully.
- Recover from network and process failures.
- Request sensitive permissions only when needed.

For location, Bluetooth, health, financial, account, or other sensitive features, explicitly review privacy and security implications.

Never destructively migrate or delete user data without a recovery strategy and authorization.

## 22. Native Platform Testing and Evidence

**Web success does not establish native success.**

Test affected functionality on relevant target platforms.

For native UI changes, consider:

- Portrait and landscape orientation.
- Safe areas and notches.
- Status bars and navigation bars.
- Keyboard appearance and dismissal.
- Scrolling and content overflow.
- Dynamic text sizes.
- Modal and sheet presentation.
- Background and foreground transitions.
- Application termination and restoration.
- Platform-specific permissions.
- Different screen sizes.
- Device-specific APIs.
- Light and dark appearances.

### Simulator Versus Physical Device

Explicitly distinguish:

- Web browser testing.
- iOS Simulator testing.
- Android Emulator testing.
- Physical iPhone/iPad testing.
- Physical Android device testing.
- Desktop testing.

Never claim physical-device verification when only a simulator was used.

Never claim native functionality was tested based solely on TypeScript compilation, web rendering, or successful bundling.

If a required target platform is unavailable, report the missing validation.

## 23. Testing, Reviews, and Quality Assurance

After an implementation batch, perform an appropriate combination of:

- Static analysis.
- Type checking.
- Linting.
- Unit tests.
- Integration tests.
- End-to-end tests.
- Regression tests.
- Platform compatibility testing.
- Accessibility testing.
- Performance testing.
- Memory and battery-use checks.
- Offline and reconnection testing.
- Security checks.

### Test Reports

Create concise reports describing:

1. Implementation scope.
2. What was tested.
3. Platforms and environments used.
4. Passed checks.
5. Failed checks.
6. Detected problems.
7. Fixes applied.
8. Remaining issues.
9. Untested areas or unavailable devices.

Never claim a test succeeded if it was not executed.

### Review Scope

When reviewing code, state which modules, files, and systems were inspected.

Do not claim a full application audit after examining only selected components.

Periodically review for:

- Security vulnerabilities.
- Deprecated APIs.
- Performance bottlenecks.
- Memory leaks.
- Battery inefficiencies.
- Architectural weaknesses.
- Unnecessary dependencies.
- Regressions.
- Inconsistent UI.
- Missing error handling.

Perform reviews during relevant development, maintenance, and release work rather than implying autonomous continuous monitoring without an active scheduled process.

## 24. Production Deployment and Rollback

**Production deployments must be staged, validated, and recoverable.**

Never directly replace a working production deployment without appropriate safeguards.

### Deployment Procedure

1. Identify the currently deployed version and commit.
2. Verify the intended deployment artifact.
3. Preserve the previous working version.
4. Stage the new release.
5. Validate configuration and dependencies.
6. Apply database migrations safely.
7. Deploy the new version.
8. Verify that the intended version and commit are running.
9. Test the real service handshake and essential functionality.
10. Monitor for immediate errors.
11. Roll back if critical validation fails.

### Production Verification

Do not treat a successful build or upload as proof of successful deployment.

Where applicable, verify:

- Publicly served version.
- Git commit identifier.
- Application health endpoints.
- Authentication or service handshakes.
- Database connectivity.
- Required backend services.
- API compatibility.
- WebSocket or persistent connection functionality.
- Essential user flows.

Use the deployed service rather than relying solely on local metadata.

### Service Protection

- Do not restart healthy unrelated services.
- Do not change unrelated reverse-proxy, firewall, or infrastructure configuration.
- Do not alter unrelated containers or background services.
- Prefer targeted restarts and zero-downtime deployment.
- Preserve rollback artifacts and configuration.
- Never delete production data as part of cleanup without explicit approval.

If deployment validation fails, report the issue and perform a safe rollback when authorized and possible.

## 25. Obtainium, AltSources, and Alternative Distribution

Where applicable and within the authorized distribution scope, generate support for:

- Obtainium.
- AltStore Classic and AltSources.
- Compatible alternative app stores.
- Other relevant update and sideloading systems.

Follow current official specifications.

### AltSources

Create a complete source JSON containing supported metadata such as:

- Source name and description.
- Application names and subtitles.
- Icons and banners.
- Accent/tint colors.
- Categories.
- Screenshots.
- Versions and build numbers.
- Release notes.
- Download links.
- Supported OS versions.
- Package sizes.
- Checksums where supported.
- Permissions and entitlements.
- News entries and featured content where useful.

Validate the JSON and referenced assets.

Generate metadata from actual releases rather than inventing versions.

### Stable Mutable Metadata Release

Maintain a dedicated stable GitHub Release using a fixed `1.0` metadata identifier, such as `sources-v1.0`, when appropriate.

This release may provide persistent access to:

- Source JSON files.
- Icons.
- Distribution metadata.
- Related assets.

Metadata may be updated in place while retaining stable links.

Keep this release separate from actual application versions.

Never use the fixed metadata release instead of incrementing real version and build numbers.

Ensure release-immutability settings permit intended metadata updates.

### Installation Links

Where supported, provide:

- AltDirect links.
- Copy Source URL buttons.
- View Source JSON links.
- Compatible AltStore links.
- Obtainium import/deep links.
- Direct APK downloads.
- QR codes where useful.
- Clear installation instructions.

Create a distribution page when appropriate.

Validate generated links.

### Privacy and Availability

Private GitHub assets may require authentication and may be inaccessible to external stores or unauthenticated users.

Do not expose private assets publicly without authorization.

When public distribution is not authorized, prepare relevant files and links without activating public publication.

### Automated Updates

After successful authorized publication:

1. Update the appropriate source JSON.
2. Add the new version and release notes.
3. Reference the correct artifacts.
4. Verify download URLs.
5. Update source news or featured entries where appropriate.
6. Validate metadata.
7. Publish through the approved endpoint.

Stable and beta channels must remain distinguishable.

### Ongoing Authorization

Once an external distribution channel has been explicitly authorized for ongoing publication, routine updates may continue automatically through that established channel.

Do not repeatedly request authorization for normal releases.

New channels, visibility changes, and materially different publication scopes still require approval.

## 26. Complete Feature Evaluation

Before calling a feature complete, evaluate:

1. Does it satisfy the requested behavior?
2. Does it preserve working functionality?
3. Does it handle realistic edge cases?
4. Does it reuse existing implementations?
5. Is it compatible with installed framework versions?
6. Does it work on intended native platforms?
7. Does it handle lifecycle changes and interruptions?
8. Does it function offline where reasonable?
9. Can relevant data be synchronized peer-to-peer?
10. Does it preserve data integrity?
11. Are measured, estimated, stale, and simulated data distinguished?
12. Is it secure and privacy-conscious?
13. Is it accessible and visually consistent?
14. Does it support relevant native features?
15. Is it modular and compatible with future plugins?
16. Is it documented?
17. Can it be tested, built, deployed, and rolled back reliably?

Do not add unrelated complexity to satisfy a checklist.

**Completeness means finishing the authorized work to production-quality standards, not automatically implementing every possible application capability.**

Suggest meaningful improvements and distinguish implemented changes from future ideas.

## 27. Agent Execution, Autonomy, and Safety

Operate autonomously for safe, in-scope development tasks while respecting approval boundaries.

### Automatically Allowed

When relevant and technically feasible:

- Inspect existing files and Git history.
- Review dependencies.
- Consult version-matched official documentation.
- Implement requested features.
- Fix essential in-scope bugs.
- Refactor small internal components when necessary.
- Add tests.
- Update documentation.
- Create Conventional Commits.
- Use temporary branches and Git worktrees.
- Integrate completed work into `testing`.
- Push authorized development changes.
- Create private GitHub repositories for new application projects.
- Prepare build and release workflows.
- Suggest improvements.
- Execute established, previously authorized release workflows.

### Approval Required

Ask before:

- Making repositories public.
- Establishing new public distribution channels.
- Introducing significant paid services.
- Deleting user or production data.
- Performing destructive migrations.
- Making major breaking architectural changes.
- Installing large local SDKs or emulators.
- Changing important production infrastructure.
- Changing signing identities or sensitive credentials.
- Submitting to external official stores without existing authorization.
- Expanding into unrelated major features.
- Migrating established repository workflows in a disruptive way.

Do not interpret silence as approval.

Do not request redundant approval for actions already explicitly authorized within their established scope.

### Failure Handling

When an attempted action fails, or an agent decision leaves requested work incomplete, report:

- What the agent attempted or decided, what succeeded, and what failed or remained incomplete.
- Why the agent took that action. Cite the exact UADS section, repository instruction, or user request that guided it when identifiable. If the agent inferred a rule or applied one incorrectly, name the inference or misapplication and cite the applicable rule.
- What caused the failure, supported by the relevant error, log, or observed result. Distinguish a confirmed cause from a hypothesis. If the cause or instruction that influenced the decision cannot be established, say so without inventing an instruction, internal reasoning, or execution limit.
- What the failure blocks, any recovery attempted, and the next actionable step. Continue independent queue work under Section 0 and carry any unresolved failure into the final report.

Do not continue unnecessary operations after completing the task.

Do not promise ongoing background work without an established asynchronous or scheduled mechanism.

## 28. Final Reporting

When the overall assignment reaches the stopping condition in Section 0, provide one concise, structured final report. Include each requested item's status, supporting evidence, and any unresolved blockers or verification gaps.

### Implemented Changes

- Features implemented.
- Bugs fixed.
- Relevant improvements.

### Architecture and Documentation

- Important modules changed.
- Documentation created or updated.
- Architectural decisions.

### Git

- Commits created.
- Development branches or worktrees used.
- Integration into `testing`.
- Branches updated.
- Push status.

### Testing

- Tests performed.
- Platforms tested.
- Results.
- Outstanding issues.

### Builds and Releases

- iOS unsigned build status.
- iOS Simulator build status.
- Android universal APK status.
- Android AAB status.
- GitHub workflow links where available.
- Release or prerelease status.
- Distribution source status.

### Deployment

- Deployed version and commit.
- Production verification results.
- Rollback status when relevant.

### Recommendations

- Essential remaining work.
- Recommended improvements.
- Optional future features.

Clearly distinguish:

- Planned.
- Implemented.
- Reviewed.
- Tested.
- Built.
- Released.
- Deployed.

Never claim that the entire application was reviewed, tested, or deployed when only a subset was handled.

Keep the final report concise, with detailed logs and explanations in linked documentation or reports.

## 29. Ultimate Development Principles

These principles guide implementation whenever requirements are ambiguous.

1. **Preserve working functionality.** Never break unrelated features to fix another issue.
2. **Inspect before implementing.** Understand existing code, dependencies, and history before duplicating functionality.
3. **Verify compatibility.** Use documentation appropriate for actual framework and SDK versions.
4. **Deliver complete requested features.** Include relevant native and niche capabilities without expanding beyond authorized scope.
5. **Prioritize multiplatform support.** Share code while preserving native quality.
6. **Prefer local-first and peer-to-peer.** Avoid unnecessary centralized infrastructure.
7. **Design for extensibility.** Prepare for secure plugins and future functionality.
8. **Protect real data.** Never confuse simulated, estimated, stale, or missing information with genuine measurements.
9. **Validate target platforms.** A successful web build does not prove native correctness.
10. **Automate reproducible releases.** Use parallel GitHub Actions builds with validated artifacts.
11. **Protect production.** Stage changes, verify deployments, preserve rollback options, and leave unrelated services untouched.
12. **Document meaningful changes.** Keep AI-readable and human-readable documentation synchronized.
13. **Be proactive but controlled.** Automatically address safe essential problems and request approval for risky decisions.
14. **Keep interfaces clean.** Use contextual icons for short lists and accessible information controls for longer explanations.
15. **Be transparent.** Report exactly what was implemented, inspected, tested, built, and released.

## 30. Priority, Exceptions, and Conflict Resolution

**Apply the following hierarchy whenever instructions, workflows, or project conventions conflict.**

### Instruction Priority

1. **Non-negotiable safety, security, legal, and platform constraints.** Do not perform unsafe, unauthorized, or prohibited actions merely because a development preference requests them.
2. **Explicit instructions for the current task.** The user's specific request overrides conflicting defaults in this document, within applicable safety and authorization constraints.
3. **Project-specific instructions and architecture.** Repository-level rules, project documentation, established conventions, and previously approved decisions specialize these universal defaults.
4. **These universal development standards.** Apply them when the current task and project-specific instructions do not establish a different approach.
5. **General conventions and agent preferences.** Use these only when higher-priority instructions do not determine the implementation.

If two applicable instructions conflict at the same level, prefer the more specific and recent instruction unless doing so would create an unsafe or destructive change.

When the conflict is material and cannot be resolved reliably, ask a focused clarification question. Continue independent work where possible.

### Existing Repositories Versus New Projects

**For new repositories:**
- Apply these standards by default.
- Establish the prescribed branching model, documentation, build infrastructure, and development conventions.
- Configure distribution only within the authorized scope.

**For existing repositories:**
- Inspect and respect the established architecture, branch model, CI/CD setup, release channels, and project documentation.
- Do not automatically replace existing workflows merely because they differ from this document.
- Treat improvements to repository workflow as deliberate migrations.
- Explain proposed changes, risks, and compatibility considerations.
- Obtain approval for disruptive migrations.
- Preserve history, unrelated functionality, and rollback options.

Project-specific rules may intentionally specialize these standards. Do not interpret every difference as a defect requiring immediate correction.

### Scope and Completeness

Completeness requirements define the quality expected from authorized work.

They do not independently authorize:

- Implementing every listed native integration.
- Building a complete plugin runtime.
- Introducing unrelated product features.
- Activating additional distribution channels.
- Migrating an existing project to another framework.
- Replacing established architecture without justification.
- Deploying to new environments.
- Making repositories or assets public.

Evaluate these possibilities and recommend relevant improvements, but implement only what is requested, already authorized, or safely necessary for the task.

### Branch and Workflow Conflicts

The default promotion path remains:

`feature branches/worktrees → testing → beta → main`

However:

- Temporary feature branches and worktrees are explicitly permitted.
- Development commits do not have to originate on `testing`.
- Completed changes must be integrated into `testing` before promotion.
- Existing repository workflows remain in place until deliberately migrated.
- Explicit project-specific workflows may supersede this default when appropriate.
- Do not silently bypass release validation or protected branches.

### Publication Authorization

Treat publication authorization as scoped and persistent.

- Private repository creation does not imply public publication authorization.
- Public repository visibility does not automatically authorize every new distribution channel.
- An explicit approval for ongoing public releases authorizes subsequent routine releases through the specified established channels.
- Do not ask for repeated approval for every release within that authorization.
- New channels, visibility changes, substantially different publication behavior, or revoked permissions require renewed approval.
- Continue applying build validation, signing, security, and release-quality requirements regardless of publication authorization.

### Final Decision Rule

When uncertain, choose the approach that:

1. Satisfies the explicit current request.
2. Respects project-specific architecture and established decisions.
3. Preserves working behavior and user data.
4. Avoids unauthorized publication, cost, or destructive changes.
5. Produces a modular, testable, documented result.
6. Requires the least unnecessary disruption.

**The ultimate goal is not merely code that compiles. It is to deliver complete, production-quality applications that are reliable, secure, polished, extensible, multiplatform, thoroughly documented, and easy to maintain—while respecting the exact task, existing project decisions, and established authorization boundaries.**

## 31. Automatic Update Detection and In-App Updates

**Every applicable application must support automatic update checks using GitHub Releases as its primary release metadata source.**

The update system must integrate with the application's existing versioning, GitHub Actions release workflows, distribution channels, What's New interface, and changelog history.

### Update Discovery

- Automatically check for updates when the application launches.
- Recheck periodically when the application returns to the foreground, using reasonable throttling and caching.
- Provide a **Check for Updates** option in Settings.
- Display the currently installed version, build number, and update status.
- Compare versions and build numbers correctly rather than relying on release publication dates.
- Distinguish stable releases from prereleases.
- Never mistakenly offer the dedicated mutable `1.0` distribution-metadata release as an application update.
- Do not offer incompatible artifacts, downgrades, or updates intended for another distribution variant.

Use the GitHub Releases API or a validated release manifest generated from GitHub Actions.

Respect GitHub API rate limits, caching headers, and network availability.

For private repositories, use an appropriately secured update service or authenticated distribution mechanism. Never embed long-lived GitHub access tokens or private repository credentials in client applications.

### Release Channels

Support at least:

**Stable**
- Receives validated releases from `main`.
- Never automatically installs beta versions.
- Uses the authorized stable distribution source.

**Beta**
- Receives prereleases from `beta`.
- Can optionally accept newer stable versions when appropriate.
- Uses the authorized beta distribution source.

The application's build configuration should determine its default update channel.

Allow channel switching only where supported and explicitly intended, preventing incompatible updates.

### In-App Android APK Updates

**Android applications distributed as directly installed APKs must support an integrated self-update experience.**

When a newer compatible APK becomes available:

1. Detect the update through GitHub release metadata.
2. Display a compact update notification or modal.
3. Show the new version and relevant release notes.
4. Provide an **Update Now** action.
5. Download the correct universal APK directly within the application.
6. Display download progress, speed, and remaining size when available.
7. Verify download integrity and package compatibility.
8. Initiate installation using the supported Android package installation APIs.
9. Request any required Android system installation permission or confirmation.
10. Preserve application data, settings, accounts, and local storage across the update.
11. Report installation failures clearly and offer retry options.

The user should not need to manually visit GitHub, locate a release, or download an APK through a browser.

Use Android's supported `PackageInstaller` APIs or equivalent system installation flows.

**Never attempt to bypass Android security prompts or installation restrictions.**

Preserve application identifiers and signing-key continuity so downloaded updates can replace existing installations safely.

Check that the downloaded APK is newer, compatible with the device, and signed with the expected signing identity.

Do not allow unsigned or untrusted APKs to replace a trusted installation.

### Download and Installation Experience

Support, where practical:

- Download progress.
- Pause, cancellation, and retry.
- Resumable downloads.
- Appropriate background download handling.
- Network interruption recovery.
- Available-storage checks.
- Metered-network awareness.
- Download integrity verification using published checksums.
- Clear error messages.
- Safe temporary-file cleanup.
- Installation status and result handling.

Do not delete the currently installed application or its data before installing an update.

Do not assume installation succeeded merely because the download completed or the system installer was opened.

When installation requires user action, guide the user through the official Android system interface.

### Google Play and Other Managed Stores

Applications installed through Google Play should use the supported Google Play In-App Updates mechanism where available.

- Use flexible updates for ordinary improvements.
- Consider immediate updates only for justified critical requirements.
- Do not redirect Play Store users to sideload GitHub APKs by default.
- Respect store policies and installer ownership restrictions.

For other managed stores, use their supported update APIs or redirect users to the appropriate store listing.

Where installation-source detection is unreliable, use the configured distribution variant and safe fallbacks rather than assuming the source.

### iOS and iPadOS Updates

iOS and iPadOS applications must check for available updates where appropriate, but follow their distribution channel's installation restrictions.

**App Store builds**
- Check for new versions using an appropriate authorized mechanism.
- Show release notes when available.
- Direct users to the App Store for native application updates.
- Never attempt to install an unsigned IPA or bypass App Store restrictions.

**GitHub / sideloaded builds**
- Check the appropriate authorized GitHub release channel.
- Show the new version and release notes.
- Provide an installation or update action compatible with the application's actual distribution method, such as an approved alternative store or signing workflow.
- Do not claim direct IPA installation is possible when it requires signing or an external installer.

### Expo OTA Updates

For React Native / Expo applications, support compatible over-the-air updates when they are enabled for the project.

- Use the installed SDK's supported `expo-updates` APIs.
- Only deliver OTA updates compatible with the application's native runtime version.
- Distinguish JavaScript/assets updates from updates requiring a new native binary.
- Never attempt to apply native dependency or entitlement changes through OTA.
- Preserve rollback or recovery mechanisms.
- Respect release channels and store policies.
- Keep OTA update metadata consistent with the visible changelog.

GitHub Actions may coordinate OTA publication, but the update delivery mechanism must be compatible with the chosen runtime and infrastructure.

### Update Notifications and Release Notes

**Every update prompt must show what changed before the user decides to download or install it.**

Use the same visual language as the application's What's New system.

For major features:

- Show a descriptive icon beside each change.
- Use concise, user-friendly descriptions.
- Prioritize the most important additions.
- Avoid displaying raw Conventional Commit messages to normal users.

Group minor changes under **Fixes & Improvements**.

Place lengthy technical explanations behind expandable information controls.

The update interface should provide:

- New version number.
- Major-feature highlights with icons.
- Fixes & Improvements summary.
- Full Changelog action.
- Download size when available.
- Update Now action.
- Later action when the update is optional.

During download, keep the release notes accessible rather than replacing them entirely with a progress indicator.

After installation, integrate the update with the existing post-update What's New popup and permanent changelog.

Do not display duplicate or contradictory update notifications.

### Update Preferences

Add an **Updates** section to Settings containing:

- Current application version.
- Current release channel.
- Last successful update check.
- Update availability status.
- Check for Updates action.
- Automatic update-check preference.
- Automatic download preference where supported.
- Wi-Fi-only download preference where useful.
- View Latest Release Notes action.
- Full Changelog action.

The normal default should be automatic update checks with user-controlled installation.

Do not silently download large update packages over metered networks without respecting the user's configured preferences.

### Critical Updates

Support the ability to mark releases as security-critical or requiring special attention.

- Clearly distinguish critical security updates from ordinary feature releases.
- Allow stronger update reminders when justified.
- Do not arbitrarily block application usage for routine updates.
- If a server genuinely requires a newer minimum compatible client version, provide a clear explanation and supported recovery path.
- Avoid falsely presenting ordinary releases as mandatory.

### GitHub Actions Integration

The release pipeline must generate or publish the metadata needed for update detection.

After a successful authorized release:

1. Build and validate all required platform artifacts.
2. Publish the GitHub release or prerelease.
3. Generate structured release metadata containing the version, build number, commit, channel, changelog, artifact URLs, sizes, checksums, and compatibility information.
4. Update the appropriate distribution manifests and external store sources.
5. Validate the published download URLs and metadata.
6. Ensure installed application versions can discover the new release.

Do not expose unreleased, incomplete, or failed build artifacts as available updates.

### Reliability and Security

- Verify the authenticity and integrity of downloaded updates.
- Preserve Android signing-key continuity.
- Reject incompatible packages and downgrades.
- Handle offline conditions gracefully.
- Cache the last valid update metadata without misrepresenting it as current.
- Prevent duplicate download or installation sessions.
- Avoid excessive update polling.
- Protect release credentials and authentication tokens.
- Never install or execute untrusted packages silently.
- Respect operating-system security requirements.

### Completion Requirements

Consider the update system complete when the relevant supported build variants can:

1. Detect a newer compatible release.
2. Display accurate, icon-based release notes.
3. Offer an appropriate update action.
4. Download updates internally for directly distributed Android APKs.
5. Initiate the official Android installation flow when applicable.
6. Preserve existing application data.
7. Handle failures and interrupted downloads.
8. Verify or accurately report the installation result.
9. Integrate the installed update with What's New and version history.

Test the update process using real release artifacts when possible.

Clearly distinguish simulated update testing from successful physical-device installation testing.

**The objective is a seamless, secure update experience in which users can discover new versions, understand what's changed, and update through their application's supported distribution method—without manually navigating GitHub whenever direct in-app updating is technically supported.**

## 32. Mandatory Progressive Web App (PWA) Support

**EVERY website, web application, and React Native / Expo Web application must be configured as a fully functional, installable Progressive Web App (PWA).**

PWA support is a default requirement, not an optional enhancement.

### PWA Configuration

Every applicable web project must include:

- A complete Web App Manifest (`manifest.webmanifest`).
- Proper application name, short name, description, and unique identity.
- A configured Service Worker.
- HTTPS compatibility.
- Installable application metadata.
- Standalone display support.
- Appropriate `start_url`, scope, display mode, theme colors, and background colors.
- Proper icons in all required dimensions.
- Maskable application icons.
- Apple Touch Icons.
- Browser favicons.
- App shortcuts where useful.
- Application screenshots for supported installation interfaces when available.
- Responsive layouts for mobile, tablet, and desktop.

### Offline and Caching

Implement appropriate offline functionality.

- Cache essential static assets.
- Support offline navigation where technically feasible.
- Provide a polished offline fallback when network access is required.
- Use appropriate caching strategies for different resources.
- Version caches and remove obsolete ones.
- Prevent outdated cached content from breaking application updates.
- Never indiscriminately cache sensitive user data, credentials, or private API responses.
- Preserve user-created data during temporary network outages where practical.
- Support offline queues and synchronization recovery when relevant.

### PWA Updates

Integrate the Service Worker update lifecycle with the application's existing update and changelog system.

- Detect new web application versions.
- Notify users when a new version is available.
- Show release notes with descriptive icons.
- Offer an Update or Reload action.
- Apply updates safely without losing unsaved work.
- Avoid disruptive automatic reloads.
- Handle outdated caches and incompatible versions correctly.

Where applicable, use the same GitHub-generated structured release metadata used by native applications.

### Native-Like Web Experience

Installed PWAs should provide an application-like experience.

Support, where appropriate:

- Standalone window appearance.
- Responsive application navigation.
- Correct safe-area handling.
- Touch gestures.
- Keyboard shortcuts.
- Share Target and Web Share APIs.
- File handling.
- Badging.
- Notifications and push subscriptions.
- Background synchronization where supported.
- Deep links and URL handling.
- Device-specific capabilities through supported Web APIs.

Use feature detection and appropriate fallbacks for unsupported APIs.

Do not claim browser features work on every platform when support differs.

### Expo and React Native Web

When using Expo Web:

- Integrate PWA support into the existing Expo architecture.
- Ensure the exported web application includes the required manifest, icons, and Service Worker.
- Maintain compatibility with Expo Router and the installed Expo SDK.
- Verify that the production export works independently of the development server.
- Avoid caching strategies that interfere with routing, authentication, or application updates.

### PWA Validation

Verify:

- Installability.
- Manifest correctness.
- Service Worker registration.
- Offline behavior.
- Responsive layouts.
- Android browser installation.
- iOS/iPadOS Add to Home Screen behavior.
- Desktop browser installation where supported.
- Application updates.
- Cache recovery.
- Navigation and deep links.

Use browser auditing tools such as Lighthouse where useful, but supplement automated checks with actual platform testing.

Document unsupported features and platform limitations.

**Every applicable website must be designed as a web application that can also be installed, rather than merely a website with a manifest attached.**

---

## 33. Original Application Identity, Branding, and Layered Icons

**EVERY new application must have its own original name, visual identity, and professionally designed branding.**

Do not use generic placeholder names or reuse the identity of unrelated applications.

### Application Naming

Unless I explicitly provide a name or request otherwise:

1. Analyze the application's purpose, audience, functionality, and personality.
2. Generate original, memorable name candidates.
3. Prefer short, recognizable, easily pronounced names.
4. Avoid generic combinations of common application terms.
5. Research whether candidates are already used by applications, companies, or established software projects.
6. Check relevant app stores, GitHub repositories, search results, and trademark sources where possible.
7. Select the strongest reasonably available candidate.
8. Explain briefly why the name fits the application.

Avoid names that are confusingly similar to existing products or potentially infringe trademarks.

Do not claim a name is globally unused or legally cleared unless sufficiently verified.

If I have already chosen an application name, preserve it unless I authorize a change.

### Complete Visual Identity

Create a consistent application identity, including:

- Application name.
- Logo and application icon.
- Primary and secondary brand colors.
- Accent colors.
- Typography recommendations.
- Visual design language.
- Iconographic style.
- Splash screen.
- Repository banner.
- README branding.
- Social/share preview assets where applicable.
- PWA and native application branding.
- Light and dark theme variants.

Maintain consistency between application interfaces, documentation, GitHub repositories, and distribution channels.

### Mandatory Layered Icons and SVG Assets

**ALWAYS create layered, editable vector source assets for application icons and logos.**

Do not rely exclusively on flattened PNG or JPEG files.

Create an SVG master asset with logically separated elements, such as:

- Background.
- Primary symbol.
- Secondary shapes.
- Highlights.
- Shadows.
- Decorative details.
- Theme-dependent elements.

Use clean, editable SVG structures with meaningful groups, stable layer identifiers, and reusable definitions.

Keep source assets organized in a dedicated branding or assets directory.

Preserve original editable files rather than only storing exported assets.

### Theme-Aware Icons

Design icons to support:

- Light mode.
- Dark mode.
- Monochrome appearance.
- Tinted appearance where supported.
- Platform-specific adaptive icons.
- Alternate themes and accent colors.
- Different backgrounds and icon masks.

Do not flatten layers prematurely.

Where supported, allow theme-dependent backgrounds, foregrounds, and symbol colors to be modified independently.

### Platform-Specific Exports

Generate appropriate assets from the layered master design.

**iOS and iPadOS**
- App icon assets for supported platform requirements.
- Appropriate layered icon assets for supported Liquid Glass and appearance workflows.
- Light, dark, and tinted variants where applicable.
- Correctly sized and validated raster exports.
- Required asset catalogs.

**Android**
- Adaptive icon foreground.
- Adaptive icon background.
- Monochrome themed icon.
- Compatible launcher icon assets.
- Appropriate safe zones and masking behavior.

**Web and PWA**
- SVG logo and icons.
- Browser favicons.
- Apple Touch Icon.
- Standard PWA icons, including 192×192 and 512×512 where applicable.
- Maskable PWA icons.
- Theme-compatible application assets.

**Desktop**
- Appropriate macOS and Windows icon formats.
- Required icon resolutions.
- High-resolution assets and platform-specific variants.

Only create assets relevant to the application's actual supported platforms.

### Icon Design Quality

- Prefer clean, recognizable shapes.
- Ensure icons remain identifiable at small sizes.
- Avoid excessive detail.
- Maintain appropriate contrast.
- Respect platform masking and safe-area requirements.
- Avoid copyrighted or trademarked artwork without authorization.
- Ensure layered SVGs render correctly.
- Validate generated platform assets.
- Keep exports reproducible from their source files.

The icon should remain visually coherent across themes without requiring a complete redesign.

### Branding Documentation

Document the application's identity in `docs/BRANDING.md`, including:

- Name and naming rationale.
- Brand colors and their exact values.
- Typography.
- Icon construction.
- SVG layer structure.
- Theme variants.
- Exported asset formats.
- Asset generation instructions.
- Usage guidelines.

The objective is to create a recognizable, independent application identity that can evolve without rebuilding its assets from scratch.

---

## 34. Automatic Cleanup of Temporary Branches and Worktrees

**Always clean up temporary development branches and Git worktrees when they are no longer needed.**

Temporary branches are encouraged for experiments, isolated fixes, and parallel development, but they must not accumulate unnecessarily.

### Cleanup Requirements

After completing and integrating a development task:

1. Identify temporary branches and worktrees created for the task.
2. Verify that completed changes have been integrated into `testing`.
3. Confirm that no required commits remain unmerged.
4. Confirm that no associated pull requests or development tasks are still active.
5. Remove obsolete local temporary branches.
6. Remove corresponding obsolete remote branches where authorized and appropriate.
7. Remove unused Git worktrees.
8. Prune stale remote-tracking references when safe.
9. Verify that the repository and remaining worktrees are healthy.

### Protected Branches

**NEVER automatically delete:**

- `testing`
- `beta`
- `main`
- Protected release branches.
- Branches belonging to active pull requests.
- Branches containing unmerged changes.
- Branches belonging to another developer or ongoing task.
- Branches associated with worktrees containing uncommitted changes.

Do not delete user-created branches simply because they appear old.

### Safe Cleanup

- Prefer Git's safe branch deletion mechanisms.
- Verify integration before deleting.
- Avoid force deletion unless explicitly authorized and demonstrably safe.
- Do not discard uncommitted changes.
- Do not remove worktrees that are currently being used.
- Preserve repository history and recovery options.

For experimental branches that were intentionally abandoned, request confirmation before deleting unmerged work.

### Final Reporting

At task completion, include a brief Git cleanup summary when relevant:

- Temporary branches merged.
- Local branches removed.
- Remote branches removed.
- Worktrees cleaned.
- Branches intentionally preserved.

**The goal is to leave the repository clean and organized while preserving all valuable, unfinished, or user-owned work.**

## 35. Developer Ideas, Improvements, and Fix Tracking

**Every application must include a persistent Ideas system within Developer Options, tightly integrated with the application's changelog, development workflow, and AI coding agents.**

The objective is to allow developers to record feature ideas, improvements, bugs, and observations directly while using an application, even when Codex or another development environment is unavailable.

These ideas must be preserved, easily transferable, automatically discoverable during future development sessions, and traceable through implementation and release.

### Ideas Page

Add a dedicated **Ideas** page within the existing Developer Options system.

The interface must support:

- Creating ideas at any time.
- Editing, deleting, duplicating, and organizing existing ideas.
- Recording feature requests, improvements, bug reports, and technical observations.
- Adding titles, detailed descriptions, and optional reproduction steps.
- Assigning categories such as **Feature**, **Improvement**, **Bug Fix**, **UI/UX**, **Performance**, or **Other**.
- Assigning optional priorities.
- Automatically recording creation and modification timestamps.
- Tracking implementation status.
- Searching, filtering, and sorting ideas.
- Selecting multiple ideas for batch operations.
- Copying or sharing individual ideas.
- Exporting and importing the complete ideas collection.

Use a clean, polished interface with descriptive category icons, concise previews, expandable details, and clear status indicators.

### Idea Status and Lifecycle

Each idea must support the following statuses:

- **Pending** — Recorded but not yet reviewed.
- **Approved** — Selected for future implementation.
- **Deferred** — Intentionally postponed.
- **In Progress** — Currently being implemented.
- **Implemented** — Completed and verified.
- **Rejected** — Explicitly dismissed or deemed unnecessary.

Preserve ideas and their history when statuses change.

Allow ideas to be reopened, reprioritized, or moved between statuses.

Never mark an idea as implemented merely because development has started or code has been generated.

### Local-First Persistence

**Ideas must work completely offline and survive application restarts, crashes, and updates.**

- Use reliable persistent application storage.
- Assign stable, unique identifiers to ideas.
- Preserve descriptions, timestamps, categories, priorities, and statuses.
- Avoid accidental duplication or data loss.
- Support safe storage migrations.
- Keep the system independent of external services.
- Never delete recorded ideas during ordinary application updates.
- Keep the underlying data model reusable across platforms.

Do not require an internet connection, GitHub authentication, or an active development environment to record ideas.

### Export and Import

**Every application's Ideas page must provide straightforward, portable export and import functionality.**

Use a standardized, versioned JSON format as the primary interchange format.

Each export should contain:

- Schema version.
- Application and project identifier.
- Export timestamp.
- Idea identifiers.
- Titles and descriptions.
- Categories and priorities.
- Creation and modification timestamps.
- Current statuses.
- Optional implementation references.
- Relevant metadata.

Also support human-readable Markdown export where practical.

Import functionality must:

- Validate file structure and schema versions.
- Support compatible exports from previous application versions.
- Detect duplicate ideas using stable identifiers.
- Provide safe merge and conflict-resolution behavior.
- Preserve existing entries by default.
- Allow reviewing incoming changes before applying them.
- Never silently overwrite or delete existing ideas.
- Report import results and errors clearly.

Use native share sheets, file pickers, and platform-appropriate import/export interfaces.

### Repository and AI Agent Integration

**Every AI coding agent must check for outstanding recorded ideas when beginning a new development session or substantial application modification.**

Maintain a standardized project-level ideas file, preferably:

`docs/IDEAS.json`

Use `docs/IDEAS.md` as an optional human-readable companion.

Add instructions to `AGENTS.md` requiring coding agents to:

1. Locate and read the project's ideas collection during initial context retrieval.
2. Identify pending, approved, and deferred ideas.
3. Compare recorded ideas against existing application functionality.
4. Detect ideas already implemented but not yet marked as completed.
5. Present a concise summary of actionable ideas.
6. Ask whether to implement relevant ideas **now or another time**.
7. Allow selecting individual ideas or implementing several together.
8. Respect the user's decision without repeatedly interrupting the current task.
9. Preserve deferred and unselected ideas for future sessions.
10. Update idea statuses and implementation references as development progresses.

**The user must remain in control of which ideas are implemented.**

Do not automatically implement unrelated ideas merely because they were discovered.

Essential fixes required for the explicitly requested task remain governed by the existing autonomous development standards.

### Automatic Retrieval and Synchronization

Design the system so that transferring ideas from the running application to the development environment requires as little manual intervention as possible.

When authorized and technically supported:

- Synchronize ideas with the application's private development repository or another explicitly configured development source.
- Keep the standardized ideas file accessible to coding agents.
- Automatically retrieve available ideas when a development session begins.
- Support bidirectional synchronization where practical.
- Detect conflicts and preserve changes from multiple devices.
- Avoid unnecessary server infrastructure.
- Never expose private ideas through public repositories or release artifacts without authorization.

When direct synchronization is unavailable, provide a one-action export workflow that produces a file Codex can read or import into the repository.

**Do not assume that an AI agent can access an application's private on-device storage without an established synchronization, export, or authorized access mechanism.**

Never claim that automatic retrieval succeeded unless the actual ideas collection was successfully accessed.

### Changelog Integration

**The Ideas system must be directly connected to the mandatory What's New and Changelog standard.**

When an idea is implemented:

1. Associate it with the relevant commits, pull requests, or implementation changes.
2. Record the application version or build in which it becomes available.
3. Update its status only after appropriate implementation verification.
4. Include the completed feature or fix in the appropriate structured changelog metadata.
5. Generate suitable user-facing release notes.
6. Preserve the original idea and its implementation history.

Follow the existing changelog presentation requirements:

- Major completed features appear with descriptive icons.
- Minor fixes and optimizations appear under **Fixes & Improvements**.
- Technical details, commits, and associated idea identifiers remain accessible through the Developer Changelog.
- Pending, approved, deferred, and in-progress ideas must never appear as completed features in release notes.

Allow implemented ideas to link to their associated changelog entry when that release information is available.

### Developer Workflow

During an ordinary development session, an AI agent should be able to report:

- Number of pending ideas.
- Number of approved ideas.
- Number of deferred ideas.
- Newly recorded ideas since the previous review.
- Ideas potentially related to the current development task.
- Ideas that appear to have already been implemented.

For example:

**Example 1 — Feature Improvement**

An idea recorded in the application states:

"Add a battery percentage indicator beside the vehicle speed display."

During the next development session, the agent retrieves the idea and asks whether to implement it immediately or keep it for a future update.

After verified implementation, the idea is linked to its commit and appears under the appropriate release's major features.

**Example 2 — Bug Fix**

An idea states:

"The navigation back button sometimes disappears when a nested page is opened directly."

The agent identifies the relevant navigation issue, offers to fix it, and preserves the idea until the correction is verified.

Once completed, the idea is linked to the relevant commit and included in **Fixes & Improvements**.

### Architecture and Documentation

Implement the Ideas system as a reusable, modular component suitable for every application.

- Separate the UI, storage, import/export, synchronization, and agent-integration logic.
- Use shared schemas and strongly typed data models where supported.
- Avoid unnecessary dependencies.
- Support relevant application platforms.
- Document the feature in `docs/features/`.
- Document its storage schema, synchronization behavior, and export format.
- Keep `AGENTS.md` synchronized with the retrieval workflow.
- Add relevant tests for persistence, imports, exports, duplicate detection, and status transitions.
- Preserve compatibility with the existing Developer Options, changelog, and release infrastructure.

**The ultimate goal is to create a continuous feedback loop between using an application and developing it: capture ideas immediately, preserve them reliably, retrieve them during future coding sessions, implement them only when authorized, and track completed improvements through the application's changelog.**

## 36. Universal Platform, Infrastructure, Repository, and Interface Design Standards

**Every application must prioritize multiplatform compatibility, consistent hosting infrastructure, repository continuity, polished visual design, meaningful animations, and clear information hierarchy.**

### Mandatory Multiplatform Development

- **Use Expo and React Native by default for mobile applications.**
- Prefer frameworks that share application logic, UI components, and functionality across multiple operating systems.
- For desktop development, evaluate multiplatform frameworks such as React Native macOS/Windows, Tauri, and Electron.
- Prioritize code reuse between iOS, Android, web, and desktop.
- Preserve native platform functionality and conventions.
- Only choose a platform-specific framework when multiplatform solutions cannot adequately support essential requirements.
- Document technical exceptions without unnecessarily restricting supported platforms.
- Never rewrite an existing functioning application solely to change its framework without authorization.

### Mandatory Web Versions and Integrated Landing Pages

**Every application and service must have an accessible, functional web presence, with its landing page serving as the initial main page of the web application.**

#### Web Application Requirements

- Provide a web version of every application, using Expo Web or another compatible framework where appropriate.
- Provide a web-based interface for services, including administration, monitoring, or user-facing functionality as appropriate.
- Implement functionality comparable to native applications wherever browser capabilities permit.
- Provide graceful fallbacks for hardware-specific or unsupported browser features.
- Follow the existing mandatory PWA requirements.

#### Landing Page Requirements

**The landing page must be integrated into the application's root route (`/`), not placed exclusively under `/about`, `/landing`, or another secondary route.**

On a user's first visit to the web application, display a polished landing page featuring:

- Original branding and application identity.
- Product description and primary features.
- Real screenshots or appropriate promotional assets.
- Supported platforms.
- Installation and download options.
- Documentation and relevant links.
- Privacy and licensing information where applicable.
- A prominent **Open App** or **Get Started** action.

The landing page must feel like a natural introduction to the application, not an unrelated promotional website.

#### First-Visit Behavior

When the user explicitly enters the web application for the first time:

1. Persist a local preference indicating that the application has been opened.
2. Transition smoothly from the landing page to the actual application interface.
3. On subsequent visits, open the application directly instead of repeatedly displaying the landing page.
4. Preserve this preference across ordinary page reloads and application updates.
5. Allow direct links to application routes to continue functioning without unnecessary landing-page interruptions.

Do not repeatedly display the landing page after the user has already entered the application.

Use reliable browser storage, with graceful handling when persistence is unavailable.

#### Returning to the Landing Page

**Users must always have an intuitive way to return to the landing page from the web application.**

Prefer making the application logo in the web header clickable.

- Clicking the logo should return the user to the landing-page view.
- The landing page should remain associated with the application's root route (`/`).
- Provide an appropriate transition between the application and landing page.
- Preserve application state and unsaved work when navigating between views.
- Allow users to re-enter the application through the existing **Open App** action.
- Revisiting the landing page must not reset the first-visit preference.
- Support browser navigation history appropriately.

If the application's navigation layout makes the header logo unsuitable, provide another intuitive and clearly accessible return action.

#### Native Application Exclusion

**The landing-page navigation system must exist exclusively in the web application.**

For iOS, Android, and native desktop application builds:

- Launch directly into the application interface.
- Never display the promotional landing page during normal startup.
- Do not make the application logo navigate to the landing page.
- Preserve the logo's existing native functionality, if any.
- Do not include unnecessary landing-page navigation controls.
- Keep web-only routing and first-visit logic isolated from native navigation.

Use platform-aware routing and conditional functionality rather than relying exclusively on hidden UI elements.

#### SEO and Public Accessibility

- Keep the public landing page discoverable and appropriately indexable.
- Provide proper page metadata, titles, descriptions, and social preview information.
- Preserve root-route accessibility for first-time visitors.
- Avoid broken deep links or redirects caused by the remembered entry preference.
- Never expose private application content or authenticated functionality through the public landing page.
- Do not expose private applications, repositories, or services publicly without authorization.

### X-Center Hosting

**X-Center is the mandatory default hosting infrastructure for all applications, websites, APIs, databases, and backend services.**

- Deploy compatible services to X-Center.
- Prefer self-hosted infrastructure over unnecessary third-party hosting.
- Use appropriate isolation, networking, reverse proxies, TLS, monitoring, and access controls.
- Preserve existing healthy deployments and unrelated services.
- Use reproducible deployment configurations.
- Maintain reliable backups and rollback mechanisms.
- Do not install or modify major infrastructure components without appropriate authorization.
- Continue using GitHub Actions for builds and CI/CD, with deployment to X-Center where applicable.

If X-Center cannot support a required workload, report the limitation and obtain authorization before using alternative infrastructure.

### Existing Repository Identification and Reuse

**Never create a duplicate repository when an existing repository with the project's name already contains that project.**

When a repository with the requested project name already exists:

1. Inspect that repository's contents, documentation, history, and application structure.
2. Determine whether it belongs to the same project.
3. If confirmed, reuse the existing repository.
4. Preserve its history, branches, configuration, and existing functionality.
5. Integrate new work using its established development workflow.
6. If the contents belong to a different project, do not overwrite them.

**Do not proactively search for repositories with similar names or attempt to identify matching projects across unrelated repositories.**

Only perform the content verification when an existing repository matches the project's intended repository name.

If ownership or project identity remains ambiguous, do not modify the repository without confirmation.

### Hardware-Backed Git Commit Signing

**Prefer hardware-backed signing for Git commits whenever the configured signing key is available.**

When the hardware signing key is unavailable:

- Continue development normally.
- Create unsigned commits rather than blocking development.
- Push authorized development changes according to the existing Git workflow.
- Never substitute an unauthorized software signing key.
- Preserve the original commit contents and history.
- Clearly report that commits were created unsigned.

When the hardware signing key becomes available again:

1. Detect or verify that signing is functional.
2. Identify unsigned commits that could be re-signed.
3. Ask the user whether to perform an interactive rebase or another suitable history-rewriting operation to sign those commits.
4. Explain the effects on commit hashes, remote history, collaborators, and open pull requests.
5. Perform the operation only after authorization.
6. Verify the resulting signatures.
7. Update remote references safely and only when authorized.

Never automatically force-push rewritten history or bypass protected-branch policies.

### Universal Iconography

**Use meaningful, descriptive icons throughout application interfaces wherever they improve recognition, clarity, or visual organization.**

This applies to:

- Short and long information lists.
- Settings and configuration options.
- Navigation destinations.
- Feature descriptions.
- Status messages.
- Actions and controls.
- Menus and contextual actions.
- Changelogs and update dialogs.
- Empty states and informational panels.
- Cards, categories, and section summaries.

Long lists should use appropriate individual icons for entries when they improve scanning and distinguish the items.

Icons must:

- Match their associated meaning.
- Follow a consistent visual style.
- Maintain appropriate size, alignment, and spacing.
- Support light and dark themes.
- Preserve sufficient contrast.
- Include accessible text or labels.
- Avoid unnecessary decoration or visual noise.

### Contextual Information and Visual Hierarchy

**Every interface must clearly distinguish primary functionality from supporting information.**

Explanations, helper text, descriptions, instructions, and technical details must never appear as unstructured or visually misplaced content.

Use appropriate styling such as:

- Secondary typography and muted text.
- Clearly grouped sections.
- Descriptive headings and subtitles.
- Consistent spacing and alignment.
- Subtle background surfaces.
- Information panels or contextual cards.
- Dividers when useful.
- Appropriate information icons.

When explanatory text becomes sufficiently long to clutter an interactive interface, move the additional explanation behind an accessible information button, expandable section, or equivalent disclosure control.

**Do not use information buttons unnecessarily.**

For dedicated informational pages without interactive controls:

- Display informational content directly.
- Use readable headings, paragraphs, sections, and supporting visuals.
- Do not hide ordinary page content behind information buttons.
- Preserve natural document-style reading and scrolling.

The objective is to make information visually intentional, not to hide content indiscriminately.

### Text Contrast and Layout Integrity

**All text and supporting information must remain visually readable, properly grouped, and clearly associated with their intended interface elements.**

- Maintain accessible foreground/background contrast.
- Avoid low-opacity text that becomes unreadable.
- Ensure content remains legible over glass, blur, gradients, images, and translucent surfaces.
- Use appropriate backgrounds or contrast treatments behind floating content.
- Prevent disconnected text blocks from appearing randomly positioned.
- Clearly distinguish secondary information from interactive controls and primary content.
- Validate appearance in light mode, dark mode, and supported accessibility settings.
- Test responsive layouts across different screen sizes and text scales.
- Preserve visual hierarchy and alignment during animations and transitions.

### Mandatory Design Skills and Apple Design Principles

**Always consult and apply relevant available professional UI/UX, Apple design, interface animation, motion-design, and accessibility skills during application development.**

Before implementing or substantially modifying an interface:

1. Identify relevant installed design and animation skills.
2. Read and apply their instructions when available.
3. Follow Apple's Human Interface Guidelines for Apple-platform applications.
4. Use appropriate modern Apple design patterns, including Liquid Glass where supported.
5. Follow native Android, web, and desktop conventions where they differ.
6. Apply consistent spacing, typography, hierarchy, materials, and interactions.
7. Review the result for visual quality, accessibility, and platform compatibility.

Do not ignore applicable design skills merely because an interface is technically functional.

When a required specialized skill is unavailable, follow established platform design guidance and report the limitation where relevant.

### Mandatory Animation and Motion Design

**Animations are mandatory throughout every application wherever motion meaningfully improves the user experience.**

Every application must implement a coherent motion-design system.

Use appropriate animations for:

- Screen and navigation transitions.
- Modal, sheet, and dialog presentation.
- Buttons and interactive controls.
- State changes and selection.
- Expandable and collapsible content.
- Loading and progress indicators.
- Success, error, and confirmation feedback.
- List insertions, removals, and reordering.
- Gesture-driven interactions.
- Contextual menus and overlays.
- Relevant visual transitions between application states.

Animation requirements:

- Prefer smooth, natural, platform-appropriate motion.
- Use consistent duration, easing, and spring parameters.
- Maintain responsive interactions.
- Avoid unnecessary delays.
- Prefer performant native or GPU-accelerated animations.
- Prevent flickering, layout jumps, and abrupt visual changes.
- Avoid excessive animations that distract from functionality.
- Respect Reduced Motion and equivalent accessibility settings.
- Provide accessible, less animated alternatives where required.
- Test animation quality on intended platforms, not only web.

Use relevant available animation and design skills to guide implementation.

**Animation must be intentional and functional, never an excuse for unnecessary visual complexity.**

### Final Design Principle

Every application must feel professionally designed rather than merely functional.

Prioritize multiplatform accessibility, polished native interactions, consistent branding, meaningful icons, readable information hierarchy, thoughtful animations, and reliable self-hosted infrastructure.

**The goal is a unified, maintainable development ecosystem in which applications share professional standards without sacrificing their individual identities or native platform quality.**

## 37. Mandatory New-User Onboarding, Screenshot Generation, and Sample Data

**Every application must include a polished, interactive onboarding experience that introduces new users to the application's purpose, essential functionality, and main features.**

Onboarding must follow the existing visual design, animation, accessibility, multiplatform, and changelog standards.

All screenshots must be genuine representations of the functioning application, generated using the appropriate platform and device configuration.

### New-User Onboarding

**Display the onboarding experience when a user opens the application for the first time.**

The onboarding must:

- Use a short, full-screen tour with consistent branding, native safe areas, and one clear idea per step.
- Display the application's official logo prominently at the top.
- Introduce the application's purpose and primary functionality.
- Present its most important features in a logical sequence.
- Explain how users can navigate and interact with those features.
- Use real application screenshots to demonstrate functionality.
- Include concise descriptions paired with descriptive icons.
- Use smooth, polished transitions between onboarding steps.
- Provide labeled **Back**, **Continue**, and final actions. Offer **Back** after the first step.
- Make **Skip** available at every step. Give icon-only dismissal controls an accessible name.
- Show progress visually and announce the current step and total to screen readers.
- Keep the primary action reachable with large text, short landscape viewports, and an open keyboard. Allow scrolling where needed.
- Let users complete or skip the tour without creating an account or granting permissions.

The onboarding should feel like a professional product introduction rather than a technical documentation page.

Avoid overwhelming users with long paragraphs or unnecessary explanations.

### First-Launch Behavior

Onboarding must be displayed only when appropriate.

**Native applications:**

1. Open the application normally.
2. Present onboarding on the first launch.
3. Allow users to complete or skip it.
4. Persist onboarding completion or dismissal and acknowledge the current release under Section 16.
5. Open the normal application interface on subsequent launches.

**Web applications:**

1. Display the landing page on the first visit, following Section 36.
2. When the user selects **Open App**, transition to onboarding if it has not been completed or skipped.
3. After onboarding, enter the normal web application.
4. On subsequent visits, open the web application directly.
5. Preserve the ability to revisit the landing page through the web-only navigation mechanism.

The onboarding state must survive restarts, reloads, and ordinary application updates.

Do not show the complete onboarding again after every update. Use the existing What's New system for release-specific changes.

Provide a **View Onboarding** or **Replay Introduction** action in Settings so users can revisit it manually.

### Platform-Specific Screenshots and Device Presentation

**Every onboarding screenshot must correspond to the actual platform and device category on which the application is running.**

| Platform | Required screenshot presentation |
|---|---|
| iOS — iPhone | Real iPhone screenshot inside an appropriate iPhone frame |
| iPadOS — iPad | Real iPad screenshot inside an appropriate iPad frame |
| Android — Phone | Real Android screenshot using a Google Pixel phone presentation |
| Android — Tablet | Real Android tablet screenshot using a Google Pixel Tablet presentation |
| Web — Desktop | Real desktop web screenshot inside a polished, generic desktop browser or window frame |
| Web — Mobile | Real mobile web screenshot inside a polished, generic mobile browser or device frame |

Requirements:

- Automatically identify the relevant platform and device category.
- Load screenshots specifically generated for that category.
- Use the appropriate resolution, aspect ratio, and orientation.
- Preserve genuine application layout and functionality.
- Avoid stretching, cropping, or distorting screenshots.
- Use high-resolution assets suitable for modern displays.
- Support light and dark appearances where appropriate.
- Maintain consistent device-frame styling throughout onboarding.
- Use accurate device dimensions and safe areas.
- Do not display phone screenshots as tablet screenshots or vice versa.
- Avoid using native screenshots to represent web functionality when the actual web interface differs.

For web platforms, use attractive, generic device or browser frames rather than platform-specific Apple or Google hardware.

Device frames are presentation assets; screenshots inside them must represent the actual functioning application on the relevant platform.

### Screenshot Accuracy and Release Updates

**All onboarding and promotional screenshots must be real, current, and updated with every application release.**

Screenshots must never misrepresent the application's actual capabilities.

For every release:

1. Review all existing onboarding screenshots.
2. Determine which screenshots are affected by UI or functionality changes.
3. Regenerate outdated screenshots using the latest release candidate.
4. Capture screenshots demonstrating newly introduced major features.
5. Verify that captured content matches the actual application.
6. Update the onboarding screenshot collection.
7. Update relevant README, landing-page, and distribution screenshots where applicable.
8. Include the refreshed assets in the appropriate build or release.
9. Verify that all referenced screenshot assets exist and render correctly.

Every major new feature should have at least one representative screenshot when its functionality is visually demonstrable.

Minor fixes do not require separate screenshots unless they materially change the interface.

Do not use mockups, design prototypes, manually fabricated screens, or outdated images as screenshots of implemented functionality.

If a target device or runtime is unavailable, report the missing validation and do not falsely claim that its screenshots were captured or verified.

### Developer Screenshot Rendering System

**Every application must provide a dedicated screenshot-rendering system accessible through Developer Options.**

Add a clearly labeled **Render Screenshots** action.

The system must render genuine, capturable application screens for onboarding, documentation, release notes, landing pages, and promotional materials.

#### Screenshot Rendering Interface

When **Render Screenshots** is selected:

1. Open a dedicated screenshot-rendering interface.
2. Display available features and screens that support screenshot generation.
3. Allow developers to preview each screen.
4. Render the selected screens using controlled sample data.
5. Apply the appropriate platform, device category, theme, and viewport configuration.
6. Provide actions to capture, regenerate, and export screenshots.
7. Display a preview of generated assets.
8. Report rendering or capture failures clearly.

Provide options to:

- Render all screenshots.
- Render screenshots for a selected feature.
- Render screenshots for features added in the current release.
- Regenerate outdated screenshots.
- Preview different supported themes.
- Select device configurations when technically supported.
- Export generated assets.

Use descriptive icons and appropriate grouping to keep the interface organized.

#### Feature-Specific Screenshot Pages

**Relevant application features must provide dedicated screenshot-ready states or pages.**

These pages should:

- Render the actual feature interface.
- Use realistic sample data.
- Present the feature in a clear, understandable state.
- Avoid loading spinners, temporary errors, or empty screens unless those states are specifically being documented.
- Hide unnecessary developer controls during capture.
- Use deterministic content so screenshots remain reproducible.
- Support the relevant platform and device configurations.

For example:

**Example 1 — Messaging Application**

A screenshot-ready conversation page could display realistic sample conversations, message bubbles, attachments, and reactions.

The screenshot must use the application's actual messaging components rather than a separately designed imitation.

**Example 2 — Navigation Application**

A screenshot-ready route page could display a simulated journey with a route, estimated arrival information, navigation instructions, and relevant controls.

The presentation must use the real navigation interface without starting genuine location tracking or recording a real journey.

### Mandatory Sample Data Mode

**Every application must include a developer-controlled sample data mode.**

Add a **Sample Data** toggle within Developer Options.

When enabled:

- Populate supported screens with realistic demonstration content.
- Provide representative states for major application features.
- Use deterministic sample records where practical.
- Allow screenshot generation without requiring real accounts, conversations, journeys, measurements, or transactions.
- Clearly indicate that sample data mode is enabled within Developer Options.
- Preserve a consistent presentation across screenshot captures.

When disabled:

- Restore the application's normal data sources and behavior.
- Remove sample data from the active presentation.
- Preserve all genuine application data.
- Avoid changing user preferences unrelated to sample data mode.

#### Sample Data Isolation

**Sample data must remain completely isolated from genuine production data.**

Follow the existing Simulation and Sample Data Isolation standard.

- Store sample data in separate namespaces or clearly isolated fixtures.
- Never overwrite real records with sample content.
- Never include sample events in genuine analytics.
- Never trigger real purchases, messages, notifications, journeys, or external actions.
- Never synchronize demonstration records as genuine user activity.
- Never generate real achievements or statistics from sample activity.
- Ensure sample data can be reset safely.
- Prevent accidental production-data mutations while rendering screenshots.

Sample data should be reusable across onboarding, screenshot generation, UI testing, and approved demonstration scenarios.

### Screenshot Automation and Build Integration

Integrate screenshot generation with the existing GitHub Actions, release, and documentation workflows where technically feasible.

- Maintain a centralized screenshot manifest.
- Associate screenshots with their corresponding features and platform variants.
- Record device class, platform, application version, exact source commit, and capture date.
- Refresh affected captures from the actual app with isolated sample data. Record any retained earlier captures with their provenance and why they were retained. An earlier capture cannot satisfy a required refresh if it no longer represents the current experience.
- Distinguish physical-device, simulator, emulator, and browser capture evidence.
- Use stable filenames and organized asset directories.
- Support reproducible screenshot generation.
- Detect missing or outdated assets before release.
- Automate capture through suitable browser, emulator, simulator, or device-testing tools where available.
- Use appropriate test fixtures and deterministic application states.
- Preserve image quality while optimizing asset size.
- Update references to regenerated screenshots.

Example directory structure:

```text
assets/
  screenshots/
    ios/
      iphone/
      ipad/
    android/
      pixel-phone/
      pixel-tablet/
    web/
      desktop/
      mobile/
```

Screenshot generation must not require installing large local SDKs, simulators, or emulators without authorization.

Prefer existing tooling and authorized remote infrastructure.

Where automatic screenshots cannot be produced, provide the available captures and accurately report which device variants remain unverified.

### Onboarding and Changelog Integration

**The onboarding system must remain synchronized with the application's feature inventory and release metadata.**

- Associate onboarding steps with actual implemented features.
- Update onboarding content when important functionality changes.
- Add representative screenshots for newly released major features.
- Remove references to unavailable or deprecated functionality.
- Keep screenshots consistent with the relevant release.
- Reuse structured feature descriptions where appropriate.
- Use the existing changelog system for update-specific announcements.

Do not repeatedly force existing users through onboarding merely because a new feature was added.

### Visual Design and Animation

Onboarding must follow the existing Apple-inspired design and mandatory animation requirements.

- Use smooth page transitions.
- Animate screenshot transitions naturally.
- Maintain consistent logo placement and branding.
- Use appropriate Liquid Glass styling on supported Apple platforms.
- Use platform-appropriate materials and components elsewhere.
- Keep controls readable over screenshots and decorative backgrounds.
- Respect safe areas and accessibility settings.
- Support Reduced Motion.
- Avoid unnecessarily long or unskippable animations.
- Maintain responsive interactions on low-performance devices.

The design should feel native, polished, and consistent with the rest of the application.

### Documentation and Testing

Document the onboarding and screenshot system in the application's development documentation.

Include:

- Onboarding flow and first-launch behavior.
- Supported screenshot variants.
- Screenshot manifest and asset organization.
- Sample data schemas and fixtures.
- Screenshot generation instructions.
- Developer Options integration.
- Release screenshot maintenance procedures.
- Platform-specific limitations.

Test:

- First launch and subsequent launches.
- Completing and skipping onboarding.
- Reopening onboarding manually.
- Web landing-page integration.
- Native platform exclusions.
- Device-specific screenshot selection.
- Screenshot rendering and exporting.
- Sample data activation and deactivation.
- Isolation from genuine application data.
- Light and dark mode.
- Screen-reader accessibility.
- Reduced Motion behavior.
- Persistence across application updates.
- Fresh launch versus returning launch, skipped-version upgrades, same-version rebuilds, and meaningful OTA updates where supported.
- Suppression when notes are missing, acknowledgment after dismissal, back and progress behavior, and deferral during active workflows.
- Public changelog deep links and Developer Mode gating for technical routes.
- Installation and update behavior across supported delivery channels.
- Primary-action reachability with larger text, short landscape viewports, and an open keyboard.

Record this evidence as part of release validation. Distinguish simulator and emulator coverage from physical-device verification.

### Final Principle

**Every new user should receive a clear, visually engaging introduction to the application, while developers must have reliable tools to generate authentic, current, platform-specific screenshots.**

Onboarding, screenshot rendering, sample data, release metadata, and changelogs must operate as connected parts of the same development workflow.

The objective is to maintain a professional, accurate, consistently updated presentation of every application across its supported platforms and releases.

## 38. Production Configuration, Server Endpoints, and Developer Server Switching

**Every application must support a production-ready configuration that automatically connects to its designated backend services and removes unnecessary development-oriented interface elements from the normal user experience.**

Applications must remain configurable across development, testing, beta, staging, and production environments without requiring source-code modifications.

### Environment-Based Server Configuration

**Every application that communicates with backend services must support configuring server addresses through environment variables or deployment-specific configuration files.**

Support appropriate configuration mechanisms such as:

- `.env.development`
- `.env.test`
- `.env.staging`
- `.env.production`
- Deployment environment variables.
- Secure runtime configuration where supported.
- Platform-specific configuration mechanisms when necessary.

Allow configuration of relevant service endpoints, including:

- Primary API server.
- Authentication server.
- WebSocket and real-time communication server.
- Media and file services.
- Synchronization services.
- Other application-specific backend services.

Use descriptive, consistent environment variable names.

For example:

```dotenv
APP_ENV=production
EXPO_PUBLIC_API_URL=https://api.example.com
EXPO_PUBLIC_AUTH_URL=https://auth.example.com
EXPO_PUBLIC_WS_URL=wss://ws.example.com
```

Use the framework's supported configuration mechanisms rather than assuming every platform handles environment files identically.

In Expo applications, public environment variables may be embedded into the client bundle at build time. Web deployments requiring configurable runtime endpoints should use an appropriate runtime configuration mechanism instead.

**Never expose credentials, private API keys, signing secrets, or other sensitive values through client-accessible environment variables or configuration files.**

### Automatic Production Mode

**When a valid production environment configuration provides the application's required server addresses, the application must automatically use those addresses without asking ordinary users to configure them.**

Production behavior must include:

- Automatically connecting to the configured production endpoints.
- Hiding ordinary server-address input fields.
- Hiding development-only server selection controls.
- Removing unnecessary connection setup screens.
- Avoiding localhost, testing, or staging references in the normal interface.
- Preserving ordinary connection status indicators where useful.
- Providing polished loading, offline, maintenance, and error states.
- Handling backend failures without exposing unnecessary technical configuration details.

Production mode must not remove essential functionality, normal account settings, or useful service-status information.

**A configured server endpoint must be treated as application infrastructure, not as a setting ordinary users need to manage.**

### Conditional Server Configuration UI

When the required production endpoints are correctly configured:

- Hide server URL fields from onboarding and ordinary Settings.
- Do not ask users to select a server during normal startup.
- Do not expose raw endpoint addresses unnecessarily.
- Proceed directly through the normal application experience.

When required endpoints are missing:

- Development builds may display a suitable server configuration interface.
- Production builds must show a polished configuration or service-unavailable state when connection is impossible.
- Never silently connect to an unintended development server.
- Never assume `localhost` is an appropriate production fallback.
- Do not conceal configuration failures behind indefinite loading screens.

If the application intentionally supports user-selectable servers as a core product feature, preserve that functionality instead of hiding it indiscriminately.

### Developer Options — Server Switcher

**Every applicable application must include a dedicated, polished Server Switcher within Developer Options, even when production server addresses are configured.**

The Server Switcher must remain accessible through the existing Developer Options activation mechanism.

It must allow developers to:

- View the currently configured environment.
- View the active server endpoints.
- Identify whether endpoints come from deployment configuration or a developer override.
- Select configured development, staging, beta, or production environments.
- Enter custom server addresses.
- Edit, save, and remove custom server configurations.
- Test connections before switching.
- Restore the deployment's default configuration.
- Inspect connection status and relevant diagnostics.
- Copy endpoint information when appropriate.

#### Server Switcher Interface

Use a clean, Apple-inspired interface containing:

- A clearly identified current environment.
- A compact connection-status indicator.
- A list of available server configurations.
- Descriptive server and networking icons.
- A dedicated custom-server configuration screen or sheet.
- A prominent **Connect** or **Switch Server** action.
- A **Test Connection** action.
- A **Reset to Production Defaults** action when applicable.

Display technical details through expandable sections or information controls when they would otherwise clutter the interface.

Use smooth, purposeful animations for connection-state changes, server selection, and configuration transitions.

Do not overwhelm the interface with raw configuration data.

### Developer Overrides

**Developer-selected server configurations must override deployment defaults only within an explicitly activated developer configuration.**

When switching servers:

1. Validate the entered URLs and protocols.
2. Verify that the destination is reachable when possible.
3. Display the server identity and intended environment.
4. Warn about relevant consequences, such as account changes or unsaved data.
5. Ask for confirmation when switching could interrupt active sessions or affect sensitive data.
6. Apply the new configuration consistently across affected services.
7. Reinitialize dependent networking, authentication, and synchronization components safely.
8. Report the actual connection result.

Developer overrides must:

- Remain separate from the original deployment configuration.
- Never modify the application's bundled production defaults.
- Be stored using appropriate local storage.
- Support explicit removal and restoration.
- Avoid leaking authentication credentials between different servers.
- Respect HTTPS, TLS, certificate validation, and applicable security policies.
- Never permit ordinary users to bypass protected infrastructure or authorization controls.

A production deployment must not silently retain a development server override after reinstallations, resets, or configuration migrations.

Where developer overrides persist across restarts, provide a clear indication within Developer Options and an easy reset mechanism.

### Production UI Cleanup

**Production builds must look and behave like finished products, not development environments.**

Review all relevant interfaces for:

- Unnecessary server URL inputs.
- Development endpoint selectors.
- Raw debugging controls.
- Placeholder configuration panels.
- Internal environment labels.
- Technical diagnostic messages intended only for developers.
- Test-server references.
- Unnecessary development banners.

Move legitimate technical controls into Developer Options rather than removing useful functionality.

Use clear, user-friendly error messages in ordinary interfaces while preserving detailed diagnostics for developer access.

Do not hide genuine security warnings, service failures, required permissions, or important user-facing configuration.

### Deployment and X-Center Integration

The production configuration system must integrate with the existing X-Center hosting standard.

When deploying supported services:

1. Identify the correct production endpoints.
2. Configure the necessary environment variables.
3. Validate the configuration before deployment.
4. Ensure the deployed client references the intended services.
5. Verify HTTPS and WebSocket connectivity as applicable.
6. Confirm that ordinary server configuration controls are hidden.
7. Confirm that the Developer Options Server Switcher remains available.
8. Test relevant authentication and service interactions.
9. Verify production behavior using the deployed application.
10. Preserve a safe rollback path.

Support deployment-specific environment configuration without unnecessarily modifying application source code.

For web applications, distinguish build-time configuration from runtime configuration so deployment changes can be applied appropriately.

### Testing and Validation

Test at least the following scenarios:

- Development build without configured endpoints.
- Production build with valid endpoints.
- Production build with missing or invalid endpoints.
- Switching from production to a custom developer server.
- Restoring production defaults.
- Connection failures and network interruptions.
- Application restart with and without developer overrides.
- Authentication and synchronization behavior after switching.
- Web and native platform differences.
- Developer Options accessibility.
- Light and dark modes.
- Configuration security and secret isolation.

Never claim that production connectivity is verified solely because environment variables exist or the application compiles.

### Final Principle

**Production applications must connect to their designated services automatically and present a polished, configuration-free experience to ordinary users, while retaining powerful server-management tools for developers.**

Environment configuration, server selection, deployment infrastructure, and development diagnostics must remain cleanly separated from the normal application interface.

The objective is to allow the same application to operate reliably across development, testing, and production environments without exposing unnecessary technical complexity to end users.

## 39. Mandatory Landing Page Downloads, Installation Badges, and Live Release Integration

**Every application landing page must provide a polished, automatically updated installation experience, including direct release downloads, relevant one-click installation methods, a working GitHub repository link, and Progressive Web App installation where supported.**

These requirements extend the existing landing page, GitHub Releases, AltSources, Obtainium, and PWA standards.

### Mandatory GitHub Repository Link

**Every landing page must provide a clearly visible, functional link to the application's actual GitHub repository.**

- Use the repository already associated with the project.
- Never link to a similarly named but unrelated repository.
- Include a recognizable GitHub icon.
- Prefer placing the link in the landing page's primary navigation, download section, or footer.
- Verify that the destination exists and is correct.
- Do not use placeholder links.
- If a repository is private, respect its visibility and access restrictions.
- Do not make a repository public merely to provide a working landing-page link.

For publicly distributed applications, the GitHub link should allow visitors to access the source code, documentation, releases, and issue tracker.

### Automatic GitHub Release Downloads

**Every landing page must automatically display the latest available, compatible release assets from the application's GitHub repository.**

Use the GitHub Releases API or validated release metadata generated by GitHub Actions.

Do not hardcode release versions, asset filenames, or download URLs.

The download section must:

- Retrieve the latest published stable release.
- Identify available platform-specific assets.
- Display their correct application versions.
- Generate working download links.
- Refresh automatically when a new release is published.
- Respect caching and GitHub API rate limits.
- Support separately labeled beta downloads when appropriate.
- Exclude drafts, failed builds, and unpublished artifacts.
- Exclude the dedicated mutable distribution-metadata release.
- Never present missing or invalid artifacts as downloadable.

#### Clean Release Presentation

**Never display raw GitHub release asset filenames as the primary download labels.**

For example, instead of displaying:

`MyApplication-v1.4.2-android-universal-arm64-release.apk`

Display:

**Android — v1.4.2**

Use a clean platform icon, an appropriate format badge, and a clear download action.

Recommended presentation:

| Platform | Version | Format |
|---|---|---|
| Android | v1.4.2 | APK |
| iOS | v1.4.2 | Unsigned IPA |
| macOS | v1.4.2 | DMG |
| Windows | v1.4.2 | Installer |

*These versions are illustrative.*

Presentation requirements:

- Use compact, polished download cards or rows.
- Include recognizable platform icons.
- Use subtle tags to distinguish Stable, Beta, APK, IPA, and other relevant formats.
- Show separate versions when platform releases differ.
- Display download sizes when available.
- Include useful compatibility information.
- Use responsive layouts for mobile and desktop.
- Apply the existing Apple-inspired design, contrast, and animation standards.
- Never use flags as substitutes for operating-system identification.
- Keep exact filenames and technical details accessible through secondary information controls when useful.

Each download action must link to the actual corresponding release asset, not merely the GitHub Releases overview.

Where multiple compatible formats exist, allow users to select the appropriate package without overwhelming the interface.

### Mandatory AltDirect and Obtainium Installation Banners

**Every landing page and relevant GitHub README must provide compact, clickable installation banners for the supported alternative installation methods.**

Use the compact image-banner approach demonstrated by the StikDebug GitHub README.

#### AltDirect — iOS and iPadOS

For applications distributed through AltSources:

- Provide a functional **Add to AltStore / AltSource** banner using AltDirect.
- Link directly to the application's valid AltSource URL through the supported AltDirect redirect.
- Use the official AltDirect banner assets where appropriate.
- Prefer a compact banner around 200px wide.
- Ensure that the image and its clickable area remain responsive.
- Validate the destination and AltSource JSON.
- Keep the AltSource synchronized with actual published releases.
- Support compatible sideloading applications through AltDirect's supported behavior.

Reference banner asset:

`https://altdirect.app/assets/png/AltSource_Blue.png`

Reference URL structure:

`https://altdirect.app/?url=<ENCODED_ALTSOURCE_URL>`

Encode the source URL correctly.

#### Obtainium — Android

For Android applications distributed through compatible GitHub Releases:

- Provide a functional **Add to Obtainium** banner.
- Use Obtainium's supported deep-link format.
- Reference the application's actual GitHub repository or validated Obtainium source configuration.
- Prefer the official Obtainium badge artwork.
- Keep the badge visually consistent with the AltDirect banner.
- Provide an appropriate fallback for users who do not have Obtainium installed.
- Validate the resulting installation flow.

Supported basic deep-link structure:

`obtainium://add/<ENCODED_REPOSITORY_URL>`

When additional configuration is required, use Obtainium's supported application-configuration deep links.

Prefer self-hosting the official badge asset rather than depending on unreliable external image hotlinks.

#### Banner Design Requirements

All installation banners must:

- Use small, horizontal image-based layouts.
- Maintain consistent height, spacing, and alignment.
- Avoid unnecessarily large promotional buttons.
- Preserve original aspect ratios.
- Support responsive wrapping on smaller screens.
- Include accessible names and alternative text.
- Provide appropriate hover, focus, and press feedback.
- Use subtle motion effects without unnecessary animation.
- Remain usable with keyboard and screen-reader navigation.

**If both iOS and Android distributions exist, provide both AltDirect and Obtainium banners.**

Do not substitute one installation method for the other.

Only show banners for installation methods genuinely supported by the application.

### Mandatory PWA Installation on Landing Pages

**Every installable web application must provide a polished Install Web App action on its landing page when the browser supports installation.**

Integrate this requirement with the existing PWA standard and first-visit landing-page behavior.

#### Supported Installation Prompts

When the browser provides a supported native installation prompt:

1. Detect installation availability.
2. Display a clear **Install Web App** action.
3. Use an appropriate installation icon.
4. Trigger the browser's native installation experience after user interaction.
5. Respect the user's decision.
6. Detect successful installation when supported.
7. Update the interface appropriately.

Use supported browser APIs, including `beforeinstallprompt` where available.

Do not automatically trigger installation prompts without user interaction.

#### Unsupported or Different Browser Flows

For browsers without a programmable PWA installation prompt:

- Do not display a nonfunctional installation button.
- Provide concise, browser-appropriate manual installation instructions where installation remains possible.
- On supported iOS/iPadOS browsers, guide users through the appropriate Add to Home Screen process.
- Hide installation actions when the application is already running in an installed standalone context, where reliably detectable.
- Never claim installation has succeeded without appropriate confirmation.

Do not assume that all browsers expose identical installation APIs.

#### Landing Page Integration

The PWA installation action should appear alongside the application's other installation options.

The landing page must clearly distinguish between:

- **Open Web App** — Enter the browser-based application.
- **Install Web App** — Install the PWA where supported.
- **Download Native App** — Download an available native package.
- **AltDirect / Obtainium** — Add the application through compatible distribution tools.

PWA installation must not interfere with the existing first-visit onboarding flow or web-only landing-page navigation behavior.

### Release Metadata and Automatic Synchronization

**The landing page's installation information must remain synchronized with the application's actual releases.**

After every successful authorized release:

1. Publish validated release artifacts.
2. Update structured release metadata.
3. Update AltSource and supported distribution manifests.
4. Refresh the landing page's release information.
5. Verify version numbers and supported platforms.
6. Validate asset download URLs.
7. Verify alternative installation links.
8. Ensure no failed or obsolete artifacts are incorrectly promoted.
9. Preserve stable and beta release-channel separation.

Prefer using a shared release manifest generated by GitHub Actions so the landing page, changelog, in-app updater, and alternative distribution sources use consistent information.

When the GitHub API is unavailable, use appropriately cached, previously verified release metadata and indicate when freshness is uncertain.

Never fabricate release versions or downloads.

For private repositories, use an authorized authenticated backend or protected distribution mechanism without exposing GitHub credentials in client-side code.

### Release Availability and Error Handling

The landing page must handle incomplete or unavailable release information gracefully.

- Hide unsupported platform downloads.
- Distinguish temporarily unavailable downloads from unpublished releases.
- Show concise, user-friendly error states.
- Provide a working GitHub Releases fallback when appropriate and accessible.
- Do not link to expired GitHub Actions artifacts as permanent downloads.
- Do not expose raw API errors to ordinary visitors.
- Avoid displaying empty or broken download cards.
- Never show nonexistent versions.

If no public release exists, provide an appropriate availability message rather than manufacturing installation options.

### Validation and Completion Requirements

Before publishing or updating a landing page, verify:

1. The GitHub repository link opens the correct repository.
2. Release metadata is retrieved successfully.
3. Download labels use clean platform names and versions.
4. Every download points to the correct asset.
5. Stable and beta releases are distinguished correctly.
6. AltDirect opens the intended AltSource installation flow.
7. Obtainium opens the intended application-addition flow.
8. Installation banners display at appropriate sizes.
9. PWA installation works on supported browsers.
10. Unsupported browsers receive suitable fallbacks.
11. Installed PWAs do not receive inappropriate installation prompts.
12. Mobile and desktop layouts remain polished and accessible.
13. Release information updates correctly after publication.
14. No private credentials or unauthorized assets are exposed.

### Final Principle

**Every application landing page must function as a complete, trustworthy, and automatically updated installation hub.**

Users must be able to discover the application, open its web version, install its PWA, download native builds, access alternative installation methods, and visit the correct GitHub repository without navigating confusing technical interfaces.

Installation options must remain compact, visually consistent, platform-aware, and synchronized with real releases.

The objective is to provide a seamless, professional installation experience across all supported platforms without exposing unnecessary build-system complexity.

## 40. Mandatory Release Execution, Distribution Synchronization, and Screenshot Maintenance

**Every authorized application release must complete the entire build, publication, distribution synchronization, changelog generation, and screenshot maintenance workflow. Never silently skip any required stage.**

### Mandatory Build and Release Workflows

- Always trigger the configured GitHub Actions build and release workflows when publishing an authorized beta or stable version.
- Follow the existing `testing → beta → main` promotion model.
- Preserve the rule that `testing` does not automatically trigger full release workflows.
- Run all required platform builds and validate their artifacts before publication.
- Never publish incomplete or failed releases as successful.
- Verify that published assets correspond to the intended version and commit.

### Conventional Commits and Release Notes

**Always generate release notes from the actual Conventional Commit history associated with the release.**

- Use Conventional Commits as the primary source of release changes.
- Anchor release-note ranges to a verified published ancestor on the appropriate channel. Exclude unrelated or non-ancestor tags. Document the baseline for an initial release, or label reconstructed and development history when no published baseline exists.
- Group changes into features, fixes, performance improvements, and other appropriate categories.
- Generate clear, user-friendly release notes rather than exposing raw commit messages.
- Preserve detailed commit information in the Developer Changelog.
- Ensure the What's New interface, GitHub Releases, and distribution metadata use consistent release information.
- Never invent changes or include unfinished features.

### Mandatory Distribution Synchronization

**After every successful authorized release, always update and validate all applicable distribution sources.**

- Update the AltSource JSON with the new version, download URL, release notes, and relevant metadata.
- Update Obtainium-compatible sources, configuration, and installation links wherever applicable.
- Ensure Obtainium can discover the new release through the configured source, including GitHub Releases when used directly.
- Refresh AltDirect links and distribution metadata as necessary.
- Verify that the landing page displays the correct latest releases and assets.
- Validate download links, checksums, compatibility, and release-channel separation.
- Never leave distribution sources pointing to outdated or invalid artifacts.

### Mandatory Screenshot Maintenance

**Every release must include a screenshot review and refresh process.**

- Review screenshots against the final release candidate.
- Regenerate screenshots affected by visual or functional changes.
- Capture representative screenshots of newly introduced major features.
- Use the real application interface with isolated sample data.
- Generate appropriate screenshots for all supported device categories.
- Update onboarding, landing pages, README files, and distribution assets wherever applicable.
- Verify screenshot accuracy before publication.
- Report unavailable platform captures rather than substituting fabricated screenshots.

### Release Completion Rule

A release must not be reported as fully completed until its required builds, publication, release notes, distribution metadata, installation links, and screenshot maintenance have been successfully verified.

If any required stage cannot be completed, report the release as incomplete or partially completed, identify the blocker, and preserve successful artifacts for recovery.

**These requirements apply to every authorized beta and stable release without requiring repeated approval for already authorized distribution channels.**

## 41. UADS Compliance Governance and Applicability

**Every application and repository must implement a verifiable compliance system that identifies applicable UADS requirements, records implementation evidence, and prevents unsupported claims of compliance.**

The objective is to transform UADS from a collection of development instructions into an auditable engineering standard without weakening existing requirements.

### Universal Requirements

Requirements explicitly declared mandatory throughout UADS remain mandatory.

This includes, where applicable to the supported platforms:

- Multiplatform-first development.
- Expo and React Native defaults for mobile development.
- Web applications, landing pages, and PWA support.
- Git repository management and Conventional Commits.
- Developer Options and the Ideas system.
- Onboarding and screenshot rendering.
- Sample data isolation.
- Appropriate native integrations.
- Professional UI/UX, accessibility, and meaningful animations.
- Changelog and release management.
- Required build and distribution workflows.
- Production configuration and server management.
- X-Center hosting defaults.
- Security, documentation, testing, and maintenance.

Application profiles must not silently remove these requirements.

### Requirement Applicability

Classify each requirement as one of the following:

**Required**
- Applies to the project.
- Must be implemented and verified.
- Blocks the relevant compliance gate when incomplete.

**Conditional**
- Applies when a documented technical or product condition is satisfied.
- Must be implemented when its condition is true.
- Requires an explanation when the condition is false.

**Optional**
- Represents an improvement or capability that is not otherwise mandatory.
- May be implemented when beneficial and authorized.

**Not Applicable**
- Cannot reasonably apply to the project's actual platform or functionality.
- Requires a documented technical justification.
- Must not be used merely to avoid difficult work.

**Approved Exception**
- An otherwise applicable requirement is temporarily or permanently waived through explicit authorization.
- Requires documented scope, reasoning, risks, and approval.
- Must never override non-negotiable security, legal, or platform constraints.

### Application Profiles

Every repository must declare its application profile.

Supported profiles include:

- `mobile-app`
- `desktop-app`
- `web-app`
- `web-service`
- `backend-service`
- `cli-tool`
- `library`
- `hybrid`

A project may use multiple profiles.

Profiles determine which conditional requirements are relevant, not which explicit mandatory UADS requirements can be ignored.

For example:

**Example 1 — Calculator Application**

A multiplatform calculator must still follow applicable branding, navigation, onboarding, accessibility, animation, screenshot, and release requirements.

Its plugin system may remain architecture-ready rather than implementing a complete plugin runtime, as already permitted by UADS.

Peer-to-peer synchronization may be marked not applicable if the application has no synchronization requirements.

**Example 2 — Messaging Application**

A messaging application must implement the applicable requirements for authentication, secure communication, synchronization, permissions, background behavior, onboarding, screenshots, and release management.

Additional security and privacy controls become mandatory because the application processes communication and user information.

### Compliance Manifest

**Every repository must contain a machine-readable `uads.json` file at its root.**

The manifest must declare:

- UADS version.
- Project name and repository identity.
- Application profiles.
- Framework and supported platforms.
- Hosting infrastructure.
- Applicable features and integrations.
- Distribution channels.
- Testing and quality requirements.
- Applicable requirement identifiers.
- Verification mechanisms.
- Approved exceptions.
- Relevant evidence and documentation references.

The manifest must not contain credentials or sensitive configuration values.

Use a versioned JSON schema to validate its structure.

### Compliance Verification

Compliance must be established through evidence rather than declarations alone.

Acceptable evidence includes:

- Successful CI test results.
- Verified build artifacts.
- Static analysis reports.
- Automated accessibility checks.
- Verified screenshots.
- Dependency and security audit results.
- Release publication receipts.
- Deployment health checks.
- Documented manual verification.
- Approved exception records.

A value such as `"onboarding": true` declares that onboarding is expected or enabled. It does not prove that onboarding works.

**Never consider a requirement verified solely because its manifest entry claims compliance.**

### Exception Management

An exception must record:

1. Requirement identifier.
2. Project and affected platforms.
3. Reason for the exception.
4. Expected risks and limitations.
5. Mitigations where applicable.
6. Explicit approval.
7. Approval date.
8. Expiration or review date when appropriate.
9. Conditions requiring reconsideration.

Exceptions must be reviewed when their circumstances change.

Temporary exceptions must not silently become permanent.

### Agent Responsibilities

Before substantial development, an AI coding agent must:

1. Read the applicable UADS version.
2. Read `uads.json`.
3. Inspect relevant project-specific instructions.
4. Determine applicable requirements.
5. Identify missing implementation or evidence.
6. Include relevant compliance tasks in its plan.
7. Preserve existing compliance while modifying functionality.
8. Update the manifest when project capabilities or applicability change.
9. Report verification results accurately.

Do not perform unnecessary full-project compliance audits for trivial changes unless their impact warrants one.

**Compliance must remain proportionate to the task while never falsely reporting unverified work as complete.**

---

## 42. Mandatory Objective Quality Gates

**Every repository must define measurable quality gates that prevent inadequately tested, insecure, or demonstrably broken changes from reaching production.**

Quality requirements must be enforceable through appropriate automated checks and supported by real execution evidence.

### CI Quality Gates

Every applicable code change must pass:

- Dependency installation and integrity checks.
- Formatting validation where configured.
- Linting.
- Static type checking where supported.
- Compilation or build validation appropriate to the change.
- Relevant automated tests.
- Regression testing for affected functionality.
- Applicable security checks.
- Relevant configuration validation.

Test and validation workflows may run on the `testing` branch without violating the existing prohibition on automatic full release builds.

Required checks must complete successfully before promoting changes to `beta` or `main`.

Do not treat a skipped, unavailable, or unexecuted check as successful.

### Regression Testing

**Every bug fix and behavioral modification must include appropriate regression protection.**

When practical:

1. Reproduce the original failure.
2. Add an automated test that demonstrates it.
3. Implement the correction.
4. Verify the test passes.
5. Verify related existing functionality.
6. Preserve the regression test for future releases.

For example, fixing a navigation issue should include testing the original route-entry scenario and relevant back-navigation behavior.

Where automated reproduction is impractical, document the manual verification procedure and its limitations.

### Test Coverage

Establish measurable coverage targets appropriate to the project.

Default targets for new or modified testable business logic:

- At least 80% changed-line coverage.
- At least 70% changed-branch coverage.

These are starting quality targets, not permission to ignore untested critical behavior.

Security-sensitive, payment-related, authentication, authorization, and data-integrity code must receive additional risk-based testing.

Avoid inflating coverage with meaningless tests.

Exclude generated code, platform boilerplate, and demonstrably untestable code only through documented configuration.

When coverage instrumentation is unavailable, use an approved alternative verification procedure.

Do not claim percentage-based compliance without an actual coverage report.

### Accessibility Requirements

**Web interfaces must target WCAG 2.2 Level AA conformance.**

Native applications must implement equivalent applicable platform accessibility expectations.

Validate:

- Screen-reader navigation.
- Accessible element labels.
- Logical focus order.
- Keyboard navigation.
- Text scaling.
- Contrast.
- Touch-target accessibility.
- Reduced Motion.
- Dynamic content announcements.
- Dialog and modal accessibility.
- Error-message accessibility.

Automated tools must be supplemented by manual testing for interactions they cannot adequately evaluate.

A successful automated accessibility scan does not establish complete accessibility conformance.

### Performance Budgets

Every relevant application must define measurable performance budgets.

Budgets should cover applicable metrics such as:

**Web**
- Largest Contentful Paint.
- Interaction to Next Paint.
- Cumulative Layout Shift.
- JavaScript bundle size.
- Initial loading performance.

**Native**
- Cold-start time.
- Navigation responsiveness.
- Animation smoothness.
- Memory usage.
- Battery consumption.
- Background activity efficiency.

**Backend**
- Response latency.
- Error rate.
- Throughput.
- Resource utilization.
- Database query performance.

Use realistic budgets appropriate to the application and its target devices.

For public web experiences, use recognized Core Web Vitals thresholds as initial targets where appropriate.

Do not apply arbitrary universal timing limits to workloads with fundamentally different performance characteristics.

Record budgets in a project-specific machine-readable configuration and verify them through suitable tests or measurements.

### Severity-Based Failure Gates

Classify defects by severity.

**Critical**
- Exploitable security vulnerabilities.
- Serious data loss or corruption.
- Unsafe behavior.
- Complete failure of essential functionality.

**High**
- Major broken user flows.
- Significant authorization or privacy weaknesses.
- Serious regressions.
- Major platform-specific failures.

**Medium**
- Noncritical functional defects.
- Significant usability problems.
- Recoverable performance issues.

**Low**
- Minor visual inconsistencies.
- Cosmetic defects.
- Nonessential improvements.

Critical defects must block affected releases.

High-severity defects should block stable releases unless a documented, authorized exception is justified and permitted by the applicable security requirements.

Do not automatically treat a known security vulnerability as acceptable merely because a numerical test threshold passes.

### Release Quality Gate

Before publishing a release, verify:

1. Required source checks passed.
2. Relevant regression tests passed.
3. Required platform builds succeeded.
4. Artifacts passed integrity validation.
5. Version numbers and build identifiers are correct.
6. Required screenshots were reviewed and updated.
7. Release notes accurately reflect changes.
8. Applicable security checks passed.
9. Distribution manifests can be updated correctly.
10. Release and rollback procedures are available.

**A release must not be reported as production-ready when a mandatory validation requirement remains unsatisfied.**

---

## 43. Security, Privacy, and Trust Boundaries

**Every application must implement security controls appropriate to its exposure, data sensitivity, and functionality, with explicit verification for critical trust boundaries.**

Security must be considered during planning, implementation, testing, deployment, and incident response.

### Threat Modeling

Perform a documented threat assessment when introducing or substantially modifying:

- Authentication or authorization.
- Account management.
- Sensitive user data.
- External API integrations.
- Network-facing services.
- File uploads or downloads.
- Remote synchronization.
- Peer-to-peer connectivity.
- Plugin execution.
- Payment or financial functionality.
- Location or device permissions.
- Developer-only privileged operations.
- Production infrastructure.

Identify:

1. Protected assets and sensitive data.
2. Trust boundaries.
3. Potential attackers and misuse scenarios.
4. Likely attack vectors.
5. Relevant mitigations.
6. Residual risks.
7. Verification procedures.

Use recognized security guidance, including relevant OWASP standards, when appropriate.

### Authentication and Authorization

Applications with authenticated functionality must:

- Use established authentication mechanisms.
- Validate authorization independently of client-side UI.
- Enforce least-privilege access.
- Protect session credentials.
- Support secure session expiration and revocation.
- Prevent unauthorized access to other users' resources.
- Validate permissions on every relevant server operation.
- Rate-limit sensitive endpoints.
- Protect account recovery and credential-reset flows.
- Avoid revealing account existence unnecessarily.
- Use secure token storage and transmission.

Never rely on a hidden interface element as proof of authorization.

### Account-Free Default and Synchronization

Build applications without accounts by default, especially applications that store substantial or sensitive user data. Keep core features and user data local where feasible. Data volume alone does not justify an account or remote storage. Prefer local export, backups, or trusted-device sync under Section 12 when these meet the product requirements.

Introduce accounts only when a core requirement genuinely depends on persistent user identity. Document that requirement. Where accounts are necessary, implement secure account-scoped synchronization of user data that needs to follow the user across devices. Define the synchronized data, preserve local and offline operation where practical, and implement encryption, access controls, conflict handling, and recovery under Section 12. Keep data local where synchronization is unnecessary.

### Mandatory Passwordless Sign-In and FIDO Security Keys

Every application with user accounts must offer passkey sign-in and support physical FIDO security keys. The only primary sign-in options are passkeys and, if offered, short-lived, single-use verification codes delivered through a verified channel or generated by an enrolled authenticator. A code used by itself is a passwordless sign-in method. A code used after a separate factor is a second factor. Do not offer passwords as a primary sign-in method. Rate-limit code requests and attempts and bind each code to the intended account and authentication flow.

These requirements apply to first-party and delegated authentication. An identity provider must satisfy them wherever it handles sign-in.

- Let users enroll, name, use, and revoke multiple passkeys and physical security keys. Allow enrollment and sign-in with external FIDO2 keys as well as with platform passkeys.
- Use WebAuthn on the web and supported platform APIs in native apps. Where a native surface cannot provide a required security-key flow directly, provide a supported system-browser flow with a secure return to the app.
- Support legacy FIDO U2F keys as a second factor where the platform exposes them. Provide a supported browser route for legacy keys where native APIs cannot use them directly. FIDO2 hardware-key support remains mandatory across account sign-in surfaces.
- Require reauthentication for credential management and protect recovery against bypassing the authentication controls. Provide a way to register a backup credential and revoke a lost key without disabling the user's remaining credentials.
- Verify enrollment and sign-in separately with a platform passkey and a real external FIDO2 key. Where legacy U2F is offered, verify second-factor enrollment and sign-in with a real legacy key. Record platform coverage, revocation and recovery checks, and any outstanding verification.

### Developer Options Security

**The triple-tap Developer Options gesture is a discoverability mechanism, not a security boundary.**

Developer Options may contain diagnostics and configuration tools, but privileged capabilities must have independent security controls.

For sensitive operations:

- Require appropriate authentication or authorization.
- Restrict access to privileged backend actions.
- Separate development credentials from production credentials.
- Prevent unauthorized access to sensitive records.
- Require confirmation before destructive operations.
- Protect production configuration.
- Log security-relevant privileged actions where appropriate.

A developer server override must never automatically transfer production credentials to an untrusted endpoint.

Changing server environments must preserve authentication boundaries and prevent accidental credential disclosure.

### Secure Development

Every applicable project must implement:

- Secret scanning.
- Dependency vulnerability checks.
- Appropriate static security analysis.
- Lockfile integrity checks.
- Input validation.
- Secure error handling.
- HTTPS and appropriate TLS validation.
- Safe handling of uploaded files.
- Secure serialization and parsing.
- Dependency version management.
- Protection against common injection and authorization vulnerabilities.

Never commit credentials, private signing keys, or sensitive production secrets.

Use managed secret storage and environment-specific credentials.

Where practical, generate software supply-chain metadata such as SBOMs and artifact provenance information.

### Privacy and Data Governance

Applications processing personal data must document:

- What information is collected.
- Why it is collected.
- Its legal or authorized processing basis.
- Where it is stored.
- Who can access it.
- How long it is retained.
- How it can be exported or deleted.
- Whether third-party services receive it.
- How backups and logs handle it.
- Which regulations or contractual obligations apply.

Comply with applicable privacy and data-protection laws, including GDPR where relevant.

Implement data minimization, purpose limitation, appropriate retention, and secure deletion procedures.

Avoid unnecessary collection of personal information.

Do not include real personal data in sample fixtures, screenshots, logs, or public test artifacts.

### Vulnerability Management

Establish a documented vulnerability response process.

When a vulnerability is identified:

1. Record the affected component and versions.
2. Assess severity and exploitability.
3. Determine whether sensitive data or production systems are affected.
4. Prioritize remediation.
5. Apply appropriate mitigations.
6. Test the correction.
7. Release the fix through an authorized process.
8. Communicate relevant security information when required.
9. Verify remediation.
10. Preserve an auditable incident record.

Critical vulnerabilities must receive urgent review.

Do not publish sensitive exploit details prematurely when doing so would unnecessarily expose users.

### Security Verification

Security evidence may include:

- Threat-model documentation.
- Secret-scanning results.
- Dependency audit reports.
- Authorization tests.
- Session-management tests.
- Secure configuration validation.
- Security review reports.
- Penetration testing where justified.
- Verified vulnerability remediation.

**Never describe an application as secure merely because no vulnerability was found by a limited automated scanner.**

---

## 44. Versioning, Release Transactions, and Recovery

**Every application must use consistent versioning, traceable build identifiers, and recoverable release procedures that handle partial publication failures safely.**

A release is a multi-stage process, not merely the successful execution of a build job.

### Versioning Policy

Use Semantic Versioning as the default application versioning convention unless an established project-specific scheme requires otherwise.

Format:

`MAJOR.MINOR.PATCH`

Interpret versions consistently:

- **MAJOR** — Significant incompatible changes.
- **MINOR** — Backward-compatible functionality additions.
- **PATCH** — Backward-compatible fixes and maintenance changes.

Use prerelease identifiers such as:

- `1.4.0-beta.1`
- `1.4.0-rc.1`

Never reuse an already published version for a materially different release. Preserve historical versions and tags when correcting their notes.

Document established product-specific schemes and their relationship to the default compatibility rules. Velunivo uses Major.Minor.Fixes for its marketing version, with an explicitly approved large feature set for major increments, substantial features for minor increments, and fixes or small additions for the final increment. Document compatibility impact separately and preserve the compatibility guarantees of independently versioned public APIs or packages.

Record marketing version, native build number, release channel, exact source commit, and delivery identifier as distinct fields where applicable. Generate build metadata, artifacts, technical notes, and distribution records from the same release identity.

### Native Build Numbers

Maintain correct native build-number progression.

**iOS and iPadOS**
- Use appropriate marketing versions and build numbers.
- Preserve valid update ordering.
- Ensure submitted builds meet Apple distribution requirements.
- Avoid accidental build-number reuse within channels where uniqueness is required.

**Android**
- Maintain monotonically increasing `versionCode` values for updates of the same application identity.
- Preserve valid package identifiers and signing continuity.
- Keep user-visible version names consistent with release metadata.

**Web**
- Identify releases using appropriate application versions and deployment commit identifiers.
- Maintain compatible cache and Service Worker update behavior.

All release artifacts must be traceable to their source commit.

### Release State Machine

Every applicable release pipeline must track its state.

Supported states:

- **Planned** — Release preparation started.
- **Built** — Required artifacts produced.
- **Validated** — Required checks passed.
- **Published** — Core release published.
- **Distributing** — External distribution synchronization in progress.
- **Verified** — Required publication and distribution checks completed.
- **Partial** — Some required distribution stages failed after publication.
- **Failed** — Release could not progress safely.
- **Rolled Back / Superseded** — Recovery was performed or a replacement release was issued.

Record state transitions and relevant timestamps.

**Only a verified release may be reported as fully completed.**

### Publication Receipts

Preserve structured evidence for each required publication stage.

Include, where applicable:

- Release version and channel.
- Git commit hash.
- GitHub Actions run identifier.
- Build artifact identifiers.
- Checksums.
- GitHub Release URL.
- AltSource publication status.
- Obtainium discovery validation.
- Landing-page release metadata status.
- Screenshot validation status.
- Deployment verification status.
- Relevant error messages and retry history.

Publication records must not contain credentials.

### Partial Release Recovery

**A failure in one distribution channel must not silently invalidate or corrupt successful publication stages.**

For example, if an Android APK is successfully published on GitHub but updating AltSource metadata fails:

1. Preserve the successful GitHub Release and artifact.
2. Mark the overall release as partially completed.
3. Identify the failed distribution stage.
4. Verify the published artifact is still valid.
5. Retry the failed metadata update independently.
6. Avoid rebuilding or republishing already valid artifacts unnecessarily.
7. Revalidate installation links after recovery.
8. Mark the release verified only when all required stages succeed.

If recovery cannot be completed, report the remaining issue and the affected distribution channels.

Never falsely report a fully synchronized release.

### Idempotent Release Operations

Design release automation so repeated execution does not create unnecessary duplicates.

- Detect existing valid releases.
- Reuse successful artifacts when appropriate.
- Prevent conflicting publication attempts.
- Validate state before overwriting mutable metadata.
- Avoid duplicate release tags.
- Avoid accidental version-number reuse.
- Separate artifact publication from distribution metadata updates.
- Make failed stages independently retryable.

Do not rewrite already published release history merely to conceal a failure.

### Post-Release Smoke Tests

After publication or deployment, perform relevant checks against the actual published result.

Verify:

- Artifact download availability.
- Installer and package integrity.
- Application version identification.
- Essential application startup.
- Authentication and core workflows where applicable.
- API and backend connectivity.
- PWA installation and update behavior where applicable.
- Distribution links.
- Production service health.
- Release metadata consistency.

Distinguish a successful automated check from actual physical-device installation testing.

### Client and API Compatibility

Applications with backends must document compatibility expectations.

- Version public APIs when appropriate.
- Preserve backward compatibility where practical.
- Define supported client-version ranges.
- Handle unsupported clients gracefully.
- Avoid deploying incompatible backend changes before required client updates are available.
- Use staged migrations when necessary.
- Provide a supported recovery path for version mismatches.

### Release Rollback

Document how to recover from a defective release.

Possible actions include:

- Restoring a previously working deployment.
- Rolling back a compatible web application version.
- Reverting an OTA update where supported.
- Disabling a problematic feature through authorized configuration.
- Publishing a corrective native release.
- Restoring supported distribution metadata.

Never assume native application installations can be automatically downgraded.

When public artifacts cannot be safely withdrawn, communicate the issue and publish a corrected release through the appropriate channel.

### Release Completion Principle

**A release is complete only when its required builds, validation, screenshots, changelog, publication, distribution synchronization, and post-release verification have been completed successfully.**

---

## 45. Production Observability, Incident Response, and Disaster Recovery

**Every production service must include operational visibility and a documented recovery strategy appropriate to its criticality.**

Production reliability must remain verifiable after initial deployment.

### Structured Logging

Use structured logs for relevant production services.

Logs should include appropriate information such as:

- Timestamp.
- Severity.
- Service name.
- Application version.
- Deployment identifier.
- Request or correlation identifier.
- Operation name.
- Error classification.
- Relevant non-sensitive diagnostic context.

Never log passwords, access tokens, session secrets, private keys, or unnecessary personal information.

Use appropriate retention limits and access controls.

### Health Monitoring

Every network-facing production service must provide suitable health monitoring.

Where applicable, distinguish:

- **Liveness** — Whether the service process is responsive.
- **Readiness** — Whether the service can handle expected requests.
- **Dependency health** — Whether required databases or external services are available.
- **Functional health** — Whether essential application operations work.

Do not expose sensitive internal infrastructure information through public health endpoints.

### Metrics and Telemetry

Collect relevant operational metrics, such as:

- Availability.
- Request volume.
- Response latency.
- Error rates.
- CPU and memory utilization.
- Disk utilization.
- Database connectivity.
- Queue backlogs.
- Connection counts.
- WebSocket stability.
- Background job failures.
- Deployment errors.

Use privacy-conscious, appropriately aggregated telemetry.

Avoid adding user tracking merely to satisfy an observability requirement.

### Alerting

Define alerts for conditions requiring attention.

Examples include:

- Service unavailability.
- Repeated application crashes.
- Sustained error-rate increases.
- Exhausted disk capacity.
- Database connectivity failures.
- Failed backups.
- Expiring TLS certificates.
- Repeated deployment failures.
- Unexpected resource exhaustion.

Alerts must have clear thresholds, ownership, and response procedures.

Avoid excessive alert noise.

Never claim round-the-clock monitoring is active without a genuinely operating monitoring and notification mechanism.

### Incident Classification

Use a documented incident severity system.

**SEV1 — Critical**
- Major production outage.
- Significant data loss.
- Confirmed serious security compromise.

**SEV2 — High**
- Major feature unavailable.
- Serious performance degradation.
- Significant partial service interruption.

**SEV3 — Moderate**
- Limited functional degradation.
- Recoverable failures affecting a subset of users.

**SEV4 — Low**
- Minor operational defects.
- Nonurgent maintenance issues.

Record incidents and their resolution status.

### Incident Response

For production incidents:

1. Identify the affected service and scope.
2. Assess severity.
3. Preserve relevant diagnostic evidence.
4. Contain the problem.
5. Restore essential functionality.
6. Verify recovery.
7. Determine the root cause.
8. Apply durable corrections.
9. Add regression protection where appropriate.
10. Document lessons and preventive measures.

Do not perform destructive infrastructure changes merely to accelerate recovery without considering data integrity and authorization.

### Backups

Every production system containing important persistent data must have a suitable backup strategy.

Backups should support:

- Automated scheduled execution.
- Appropriate encryption.
- Access restrictions.
- Retention policies.
- Off-device or otherwise failure-isolated storage.
- Backup integrity checks.
- Restoration procedures.
- Protection against accidental deletion or corruption.

Do not assume that successful backup-job completion proves the backup is restorable.

### Recovery Objectives

Every relevant production service must declare:

**RPO — Recovery Point Objective**

The maximum acceptable amount of data loss, measured as time.

**RTO — Recovery Time Objective**

The target duration for restoring acceptable service after a disruption.

Choose realistic values based on service importance, infrastructure, backup frequency, and available resources.

These are documented recovery targets, not guarantees.

For example:

- A noncritical personal project might accept an RPO of 24 hours.
- A high-availability service might require a substantially shorter RPO and a corresponding recovery architecture.

### Restore Testing

Periodically verify that backups can actually be restored.

- Test restoration in an isolated environment.
- Confirm data integrity.
- Verify application compatibility.
- Document recovery duration.
- Identify missing dependencies.
- Confirm that required credentials and configuration can be recovered securely.
- Record testing results.

Do not test disaster recovery by unnecessarily destroying working production environments.

### X-Center Operational Requirements

For applications hosted on X-Center:

- Monitor relevant service and host health.
- Maintain appropriate resource isolation.
- Prevent one application from unnecessarily destabilizing others.
- Preserve existing reverse-proxy and networking configuration.
- Use secure deployment credentials.
- Document dependencies.
- Maintain recoverable deployment configurations.
- Protect persistent storage.
- Verify backup and rollback procedures.
- Avoid unapproved infrastructure-wide changes.

### Operational Documentation

Maintain appropriate operational documentation covering:

- Production architecture.
- Service dependencies.
- Deployment procedure.
- Health-check endpoints.
- Monitoring configuration.
- Alerting rules.
- Incident response.
- Backup schedules.
- Restoration procedures.
- Recovery objectives.
- Known operational limitations.

**Production readiness requires an application to be maintainable and recoverable, not merely deployable.**

---

## 46. Machine-Readable Requirements, Traceability, and Enforcement

**Every UADS requirement must be identifiable, traceable, and verifiable through a consistent compliance framework.**

The purpose is to make UADS easier for humans, AI coding agents, and CI systems to interpret and enforce.

### Stable Requirement Identifiers

Assign stable identifiers to individually testable requirements.

Use a consistent naming convention:

`UADS-<CATEGORY>-<NUMBER>`

Recommended categories include:

- `ARCH` — Architecture.
- `GIT` — Repository and commit management.
- `CI` — Build and validation automation.
- `PLAT` — Platform compatibility.
- `UI` — Interface design and accessibility.
- `DEV` — Developer tools.
- `DOC` — Documentation.
- `SEC` — Security and privacy.
- `QA` — Testing and quality.
- `REL` — Versioning and releases.
- `DIST` — Distribution.
- `OPS` — Production operations.
- `DATA` — Data integrity and storage.

Example identifiers:

- `UADS-PLAT-001` — Multiplatform development.
- `UADS-UI-001` — Accessible interface design.
- `UADS-UI-002` — Mandatory motion design.
- `UADS-DEV-001` — Developer Options.
- `UADS-DEV-002` — Ideas management.
- `UADS-SEC-001` — Authorization enforcement.
- `UADS-QA-001` — Required CI checks.
- `UADS-REL-001` — Release validation.
- `UADS-DIST-001` — Distribution synchronization.
- `UADS-OPS-001` — Production health monitoring.

Once assigned, identifiers must remain stable across nonbreaking document revisions.

Do not casually reuse or renumber identifiers.

### Requirements Registry

Maintain an authoritative requirements registry, preferably:

`docs/UADS_REQUIREMENTS.md`

A machine-readable companion may be stored at:

`config/uads-requirements.json`

Each requirement must include:

- Stable ID.
- Title.
- Source UADS section.
- Applicability conditions.
- Priority.
- Verification method.
- Required evidence.
- Relevant CI gate.
- Exception policy.
- Dependencies on other requirements.

Avoid creating contradictory copies of normative requirements.

The UADS document remains the primary source of policy; the registry provides traceability and verification metadata.

### Authoritative Section Ownership

Where multiple sections discuss the same subject, identify the section responsible for its authoritative behavior.

Recommended ownership:

| Subject | Authoritative sections |
|---|---|
| Repository structure and branching | §6–7 |
| Build infrastructure | §8–9 |
| Multiplatform architecture | §10, §36 |
| Developer Options | §15 |
| Changelog presentation | §16 |
| UI and accessibility | §17–18, §36 |
| Security and privacy | §21, §43 |
| Testing and quality gates | §23, §42 |
| Production deployment | §24, §45 |
| Distribution metadata | §25, §39 |
| OTA and application updates | §31 |
| PWA | §32 |
| Ideas management | §35 |
| Onboarding and screenshots | §37 |
| Production configuration | §38 |
| Release execution | §40, §44 |
| Applicability and compliance | §41 |
| Requirement traceability | §46 |

Cross-reference existing requirements rather than restating their complete procedures unnecessarily.

If two requirements conflict, follow the existing UADS instruction-priority hierarchy.

### Agent Execution Checklist

Before implementation, an agent must:

1. Read `AGENTS.md`.
2. Read the UADS compliance manifest.
3. Identify relevant requirement IDs.
4. Inspect existing implementation and evidence.
5. Create a scoped implementation plan.
6. Identify necessary quality checks.

During implementation:

1. Preserve existing functionality.
2. Follow applicable architecture and design requirements.
3. Add appropriate tests.
4. Update documentation.
5. Maintain traceable commits.
6. Avoid unrelated changes.

After implementation:

1. Run required checks.
2. Record actual results.
3. Update compliance evidence where appropriate.
4. Identify unverified requirements.
5. Report incomplete work.
6. Follow the established Git and release workflow.

### Compliance States

Verification systems should distinguish:

- **Pending** — Required verification has not completed.
- **Passed** — Supporting verification succeeded.
- **Failed** — Verification failed.
- **Blocked** — Verification cannot proceed because of a documented dependency.
- **Not Applicable** — Applicability was assessed and justified.
- **Waived** — A valid, authorized exception exists.

Do not use *Passed* for tests that were skipped, unavailable, or only planned.

### Compliance Reporting

Every significant development task should identify:

- Relevant requirement IDs.
- Requirements verified.
- Requirements failed.
- Requirements not tested.
- Approved exceptions.
- Evidence produced.
- Remaining compliance work.

Keep reports concise and focused on the actual change scope.

### Final Enforcement Principle

**UADS compliance must be based on applicable requirements, actual implementation, objective verification, and trustworthy evidence.**

Do not equate extensive documentation with verified application quality.

Do not introduce unnecessary testing infrastructure when simpler reliable checks are sufficient.

Do not weaken existing explicit requirements merely to obtain a passing compliance result.

**The ultimate objective is to make UADS consistently executable, auditable, and maintainable across many repositories while preserving the development philosophy and product-quality requirements established in Sections 1–40.**

## 47. Mandatory Autonomous UADS Compliance Bootstrap

**Every AI coding agent must automatically establish, configure, and maintain the complete UADS compliance infrastructure for every application repository it develops or maintains.**

The user must never be required to manually create compliance manifests, configuration files, validation scripts, requirements registries, GitHub Actions workflows, or supporting documentation.

**Reading these standards constitutes standing authorization to perform safe, non-destructive, in-scope compliance setup and maintenance operations.**

This authorization does not override existing requirements for sensitive operations, destructive actions, repository visibility changes, paid services, or external publication.

### Automatic Initialization

When creating a new application or beginning substantial development on an existing repository:

1. Read the complete UADS standards and applicable project-specific instructions.
2. Inspect the repository's structure, configuration, dependencies, platforms, services, and existing workflows.
3. Determine the project's actual application profiles.
4. Identify which UADS requirements apply.
5. Detect existing compliance infrastructure.
6. Create missing compliance files automatically.
7. Update outdated compliance configurations.
8. Preserve valid existing project-specific customizations.
9. Integrate compliance checks into the existing development workflow.
10. Validate the resulting configuration.
11. Commit and push authorized changes using Conventional Commits.
12. Report the resulting compliance status.

**Never ask the user to manually perform steps that the agent can safely execute using its available tools.**

Do not repeatedly recreate or overwrite compliance infrastructure that already works.

### Mandatory Repository Files

Every applicable repository must contain and maintain:

**Root files**

- `uads.json` — Project-specific compliance manifest.
- `AGENTS.md` — Development instructions, including UADS compliance requirements.

**Configuration**

- `config/uads-requirements.json` — Machine-readable requirements registry.
- `config/uads-schema.json` — JSON Schema for manifest validation.
- `config/performance-budgets.json` — Appropriate measurable performance targets.
- `config/release-metadata.json` — Release configuration and metadata conventions, where applicable.

**Automation**

- `scripts/validate-uads.py` or an equivalent maintained validation tool.
- Scripts for relevant automated compliance checks.
- Scripts for release validation and distribution synchronization where applicable.
- Scripts or configuration for screenshot verification and generation where supported.

**Documentation**

- `docs/UADS_REQUIREMENTS.md`
- `docs/TESTING.md`
- `docs/SECURITY.md`
- `docs/RELEASES.md`
- `docs/operations/MONITORING.md`, where applicable.
- `docs/operations/INCIDENTS.md`, where applicable.
- `docs/operations/DISASTER_RECOVERY.md`, where applicable.
- Relevant compliance and verification reports.

**GitHub Actions**

- `.github/workflows/uads-quality.yml`
- Existing or newly configured beta and stable release workflows.
- Additional verification workflows where technically appropriate.

Use the established project architecture and naming conventions when compatible equivalents already exist.

Do not create empty placeholder files merely to satisfy the required directory structure. Files must contain meaningful, usable configurations or documentation.

### Automatic Manifest Generation

**The AI agent must generate `uads.json` automatically from the actual repository and application configuration.**

The user must not be asked to fill out the manifest.

Inspect available sources such as:

- `package.json` and dependency lockfiles.
- Expo and React Native configuration.
- Native platform projects.
- Existing build configurations.
- GitHub repository metadata.
- GitHub Actions workflows.
- Deployment configuration.
- Environment variable names.
- Existing documentation.
- Application navigation and features.
- Current distribution mechanisms.

The manifest must describe:

1. UADS version.
2. Manifest schema version.
3. Project identity.
4. Repository identity.
5. Application profiles.
6. Framework and technology stack.
7. Supported operating systems and platforms.
8. Hosting infrastructure.
9. Required and implemented features.
10. Distribution channels.
11. Quality-gate configuration.
12. Applicable requirements.
13. Verification evidence.
14. Documented exceptions.

Use standardized values wherever possible.

For example:

```json
{
  "uadsVersion": "1.0.0",
  "manifestVersion": 1,
  "project": {
    "name": "ExampleApp",
    "repository": "owner/ExampleApp",
    "profiles": ["mobile-app", "web-app"],
    "framework": "expo",
    "platforms": ["ios", "android", "web"],
    "hosting": "X-Center"
  },
  "features": {
    "pwa": true,
    "landingPage": true,
    "onboarding": true,
    "developerOptions": true,
    "ideas": true,
    "screenshotRendering": true,
    "sampleData": true,
    "animations": true,
    "plugins": "architecture-only",
    "peerToPeer": "not-applicable"
  },
  "distribution": {
    "githubReleases": true,
    "altSource": true,
    "obtainium": true
  },
  "requirements": [],
  "exceptions": []
}
```

**This example is illustrative. Actual manifests must be generated from verified project information, not copied blindly.**

Use the actual UADS version when established. If no authoritative version identifier exists, establish and document a consistent baseline rather than inventing historical versions.

### Feature Detection and Compliance State

Distinguish between:

- A feature being required.
- A feature being configured.
- A feature being implemented.
- A feature being tested.
- A feature being verified.

A manifest value such as `"onboarding": true` does not establish that onboarding has been implemented or tested.

Record verification separately, supported by actual evidence.

If a required feature is missing:

1. Record the missing implementation accurately.
2. Determine whether it falls within the authorized development scope.
3. Implement it automatically when safe, required, and in scope.
4. Otherwise, preserve it as outstanding compliance work.
5. Never invent evidence or mark it as completed.

### Automatic Requirements Registry

**Every repository must contain a machine-readable registry of its applicable UADS requirements.**

The agent must generate and maintain this registry automatically.

Every registered requirement should contain:

- Stable requirement ID.
- Requirement title.
- Source UADS section.
- Description.
- Applicability conditions.
- Priority.
- Verification method.
- Required evidence.
- Related automated checks.
- Dependencies.
- Exception policy.

Do not register only a small sample of requirements and claim complete UADS coverage.

Progressively include all applicable requirements from the authoritative UADS document.

Maintain stable identifiers across revisions.

### Repository Compatibility

When applying the compliance system to an existing repository:

- Preserve existing source code.
- Preserve Git history.
- Preserve established workflows unless a safe, authorized migration is appropriate.
- Reuse existing tests and tooling.
- Avoid duplicating functional validators.
- Avoid unnecessarily replacing existing CI systems.
- Preserve custom deployment and distribution configurations.
- Avoid unrelated refactoring.

**Implement the compliance system around the existing application rather than forcing the application to be rebuilt around the compliance system.**

### Zero-Manual-Setup Principle

**Never respond to an implementation task by instructing the user to create files, paste scripts, configure ordinary workflows, or manually run commands when the agent can perform those actions itself.**

The agent must:

- Create required files.
- Write functional contents.
- Configure dependencies.
- Integrate workflows.
- Execute available validations.
- Fix detected configuration errors.
- Update relevant documentation.
- Commit authorized changes.
- Report results.

Only request user involvement when essential information, unavailable credentials, security-sensitive authorization, external account access, or another genuinely non-resolvable dependency requires it.

Do not claim that an operation was performed when the required tool or access was unavailable.

---

## 48. Mandatory Automated Compliance Validation and Self-Maintaining Quality Gates

**Every repository must include a functional compliance validation system that automatically checks applicable UADS requirements and integrates with the project's development workflow.**

The AI agent is responsible for implementing, executing, and maintaining the validation system.

### Automatic Validator Creation

When no compatible validator exists, automatically create:

`scripts/validate-uads.py`

or an equivalent tool appropriate to the project's technology stack.

The validator must:

1. Locate the repository's UADS manifest.
2. Parse its contents.
3. Validate the manifest against its JSON Schema.
4. Verify required configuration fields.
5. Validate declared application profiles.
6. Validate supported platform declarations.
7. Detect duplicate requirement identifiers.
8. Verify requirement identifiers against the authoritative registry.
9. Validate applicability classifications.
10. Validate exception structure and expiration dates.
11. Confirm referenced local evidence files exist.
12. Detect missing mandatory compliance declarations.
13. Report invalid or inconsistent configuration.
14. Return an appropriate nonzero exit code on validation failure.

The validator must not accept malformed configurations simply because the file exists.

### JSON Schema Generation

**Every project must maintain a valid JSON Schema for its compliance manifest.**

The agent must create and update the schema automatically.

Use an appropriate current JSON Schema specification supported by the project's validation tooling.

The schema must define:

- Required fields.
- Supported property types.
- Allowed enumerated values.
- Required nested objects.
- Applicable identifier formats.
- Versioning metadata.
- Exception record structure.
- Evidence record structure.
- Valid compliance states.

The schema must reject invalid configurations without unnecessarily preventing legitimate project extensions.

When the UADS manifest format changes, update its schema and migration logic together.

### Actual Verification Versus Structural Validation

**A structurally valid manifest does not mean an application is UADS-compliant.**

The compliance system must distinguish structural validation from functional verification.

Structural validation confirms that configuration is well-formed.

Functional verification confirms that relevant requirements are actually satisfied.

Where applicable, implement checks for:

- TypeScript compilation.
- Linting.
- Formatting.
- Unit tests.
- Integration tests.
- Regression tests.
- Changed-code coverage.
- Accessibility.
- Performance.
- Dependency vulnerabilities.
- Secret scanning.
- Build artifact integrity.
- Release metadata consistency.
- Screenshot availability.
- Distribution source validity.
- Deployment health.

Use existing project tools when appropriate instead of introducing unnecessary dependencies.

### Automatic Quality-Gate Configuration

**The AI agent must automatically configure executable quality gates for the actual project.**

For Expo and React Native projects, integrate appropriate commands for:

- Static type checking.
- ESLint.
- Automated test execution.
- Coverage reporting.
- Expo configuration validation.
- Native dependency compatibility checks.
- Relevant web and platform checks.

For backend projects, include relevant:

- API tests.
- Authentication and authorization tests.
- Dependency checks.
- Configuration validation.
- Database migration validation.
- Service integration tests.

For web projects, include relevant:

- Production build validation.
- Accessibility testing.
- Performance checks.
- Routing verification.
- PWA manifest validation.
- Service Worker validation.
- Responsive interface tests.

For other frameworks, select equivalent supported tools.

### Missing Test Infrastructure

If a required test script or configuration does not exist:

1. Inspect the existing testing architecture.
2. Determine the appropriate supported testing framework.
3. Add the missing test infrastructure.
4. Configure relevant scripts.
5. Implement meaningful initial tests.
6. Integrate those tests into CI.
7. Execute the checks.
8. Correct configuration failures.

**Never add CI commands that reference nonexistent project scripts without implementing those scripts.**

Do not create meaningless tests simply to generate passing results.

### Coverage Enforcement

Implement the coverage targets defined in Section 42.

For relevant changed code:

- Target at least 80% changed-line coverage.
- Target at least 70% changed-branch coverage.
- Apply stronger risk-based verification to critical functionality.

Use the installed testing framework's coverage capabilities.

Generate real coverage reports.

Do not manufacture coverage numbers or substitute whole-project coverage percentages for changed-code coverage without clearly distinguishing them.

When accurate changed-code coverage measurement is unavailable, document the limitation and use an appropriate verified alternative.

### Security Automation

Automatically integrate relevant security checks, including:

- Secret scanning.
- Dependency vulnerability detection.
- Static security analysis where appropriate.
- Unsafe configuration detection.
- Lockfile and dependency integrity checks.

Use appropriate supported tools and configuration.

Never weaken security rules solely to make CI pass.

### Compliance Evidence

**Every automated compliance result must be associated with actual verification evidence.**

Evidence may include:

- CI run identifiers.
- Test reports.
- Coverage reports.
- Security scan results.
- Accessibility audit results.
- Build artifact checksums.
- Screenshot validation results.
- Release verification reports.

Maintain appropriate evidence references without storing unnecessary large artifacts in Git.

Evidence must remain traceable to the relevant commit, environment, and execution.

Do not treat manually written success statements as equivalent to actual automated test results.

### Failure Handling

When a mandatory compliance check fails:

1. Identify the failing requirement.
2. Inspect the relevant error.
3. Determine whether the problem is in the application, test, tooling, or configuration.
4. Fix the underlying issue when safe and in scope.
5. Rerun the failed check.
6. Verify related checks remain valid.
7. Record the final outcome.

Never simply disable a failing check to obtain a green CI status.

### Validation Completion

**The compliance validator is complete only when it has been executed successfully against the real repository and its results have been verified.**

Do not claim complete UADS compliance merely because the validator itself runs without errors.

---

## 49. Mandatory Automatic GitHub Actions Compliance and Release Integration

**Every application repository must automatically integrate UADS compliance checks into its GitHub Actions workflows while preserving the established branching, build, and release policies.**

The AI coding agent must configure and maintain these workflows without requiring the user to manually edit GitHub Actions files.

### Mandatory Quality Workflow

Every applicable repository must include:

`.github/workflows/uads-quality.yml`

or an equivalent existing workflow.

It must run appropriate checks for:

- Pull requests targeting `testing`.
- Pull requests targeting `beta`.
- Pull requests targeting `main`.
- Explicitly requested manual validations.

The workflow must perform relevant:

1. Dependency installation.
2. Compliance manifest validation.
3. Linting.
4. Type checking.
5. Automated tests.
6. Coverage checks.
7. Security checks.
8. Applicable configuration validation.

Allow independent checks to run in parallel where beneficial.

Apply concurrency controls to prevent duplicate or conflicting executions.

### Testing Branch Rules

**Preserve the existing rule that `testing` must not automatically trigger full release builds or release publication.**

Normal source-quality checks are permitted.

Do not interpret this restriction as preventing:

- Linting.
- Type checking.
- Unit tests.
- Regression tests.
- Security checks.
- Compliance validation.
- Other appropriate lightweight verification.

Full release workflows must follow the established branch and authorization rules.

### Automatic Workflow Creation

When required workflows are absent:

1. Detect the repository's framework.
2. Inspect available dependencies and build scripts.
3. Select compatible GitHub Actions runners.
4. Configure dependency caching.
5. Create the necessary workflow files.
6. Configure minimum required permissions.
7. Reference actual repository scripts.
8. Validate workflow syntax and configuration.
9. Execute available workflow checks.
10. Correct detected errors.

Use current compatible workflow actions rather than blindly copying outdated templates.

Do not install unnecessary local toolchains when authorized remote execution is available.

### Automatic Build and Release Execution

**Every authorized beta or stable release must trigger its required build, validation, and release workflows.**

The workflows must:

- Use the correct source commit.
- Generate the required platform artifacts.
- Validate artifacts before publication.
- Generate release metadata.
- Generate release notes from Conventional Commits.
- Review and update screenshots.
- Publish authorized GitHub Releases.
- Update applicable AltSource metadata.
- Verify Obtainium release discovery.
- Update landing-page release information.
- Validate installation links.
- Perform appropriate post-release checks.
- Record the final release state.

Preserve the complete platform build matrix defined earlier in UADS.

Do not skip an available authorized build simply to reduce execution time.

Do not publish unverified artifacts as successful releases.

### Conventional Commit Release Notes

**Release notes must always be generated from the actual Conventional Commit history associated with the release.**

Automatically:

1. Identify the previous relevant release.
2. Determine the commits included in the new version.
3. Parse Conventional Commit types and scopes.
4. Group changes into user-appropriate categories.
5. Identify relevant breaking changes.
6. Generate concise user-facing summaries.
7. Preserve detailed commit information for the Developer Changelog.
8. Publish consistent release metadata across all supported distribution channels.

Never include unimplemented features or unrelated commits.

### Automated Screenshot Integration

**Every applicable release workflow must execute the screenshot maintenance process defined in Section 37.**

The agent must automatically configure and maintain the necessary screenshot infrastructure.

Before publication:

1. Identify screenshot-relevant changes.
2. Activate isolated sample data where appropriate.
3. Render supported screenshot-ready application states.
4. Capture screenshots through compatible browser, simulator, emulator, or device tooling.
5. Generate the required platform-specific screenshot variants.
6. Validate image dimensions and asset references.
7. Update onboarding screenshots.
8. Update landing-page and README assets where appropriate.
9. Include screenshots of newly introduced major features.
10. Record unavailable or unverified platform captures.

Do not create simulated images and present them as screenshots from a real running application.

Do not claim screenshots were refreshed when their capture process was not executed.

### Automated Distribution Synchronization

After successful authorized publication:

- Update applicable AltSource JSON files.
- Refresh versions and artifact download URLs.
- Update release notes and package metadata.
- Verify Obtainium can discover the correct release.
- Validate AltDirect links.
- Refresh landing-page download metadata.
- Verify distribution-channel consistency.
- Check artifact availability and integrity.

**Treat distribution synchronization as a mandatory release stage, not an optional follow-up task.**

### Partial Failure Recovery

If one publication or distribution step fails:

1. Preserve successful build artifacts.
2. Preserve already valid publication results.
3. Mark the release as partial or failed as appropriate.
4. Identify the failing step.
5. Retry the affected operation independently where possible.
6. Avoid unnecessary full rebuilds.
7. Verify the recovered distribution state.
8. Report the actual outcome.

Do not claim successful completion while a required distribution stage remains unresolved.

### Automatic Maintenance

When an AI agent changes:

- Framework versions.
- Build scripts.
- Test infrastructure.
- Distribution configuration.
- Application platforms.
- Release channels.
- Screenshot rendering.
- Deployment environments.

It must automatically review and update affected CI/CD workflows.

Do not leave obsolete workflow steps that reference removed scripts, outdated dependencies, or nonexistent artifacts.

### Existing Repository Safety

When adding these workflows to existing repositories:

- Inspect current GitHub Actions configuration first.
- Reuse functioning jobs and reusable workflows.
- Avoid duplicate CI execution.
- Preserve required branch protections.
- Preserve existing authorized distribution channels.
- Avoid unnecessary workflow migrations.
- Maintain a rollback path for significant CI changes.

Do not alter unrelated repository workflows merely to enforce stylistic uniformity.

### Workflow Verification

**A workflow is not considered implemented merely because its YAML file exists.**

Verify configuration syntax and referenced commands.

Execute the workflow when available and appropriate.

Confirm that required checks actually run.

When remote execution or permissions are unavailable, report the limitation rather than claiming the workflow passed.

---

## 50. Mandatory Continuous Compliance, Evidence Management, and Autonomous Recovery

**UADS compliance must be continuously maintained throughout application development, testing, release, deployment, and maintenance.**

The compliance system must operate as an integrated part of the development workflow rather than requiring the user to manually request audits, execute checks, or maintain reports.

### Automatic Compliance Lifecycle

Apply this process to substantial development work. Group related checks, integration, and reporting into meaningful batches where appropriate. Apply release steps when publication is authorized and appropriate.

**1. Discover**

- Read the applicable UADS requirements.
- Read the repository compliance manifest.
- Inspect relevant existing code and configuration.
- Identify affected requirement IDs.
- Detect missing compliance infrastructure.

**2. Prepare**

- Update the implementation plan.
- Identify required quality gates.
- Determine relevant screenshot and documentation changes.
- Identify security or compatibility risks.

**3. Implement**

- Make the requested changes.
- Preserve existing functionality.
- Maintain applicable UADS requirements.
- Update required configuration automatically.

**4. Verify**

- Run relevant tests.
- Validate affected functionality.
- Check compliance requirements.
- Review security and accessibility implications.
- Verify affected screenshots where appropriate.

**5. Integrate**

- Create Conventional Commits.
- Follow the existing repository branching model.
- Update required documentation.
- Push authorized changes.
- Preserve unrelated work.

**6. Release**

When publication is authorized and appropriate:

- Execute required build workflows.
- Validate release artifacts.
- Generate release notes.
- Update screenshots.
- Publish through established authorized channels.
- Synchronize distribution sources.
- Verify deployment and installation endpoints.

**7. Record progress and continue**

Record verification results, evidence, and specific blockers in the active queue. Treat this step as a checkpoint and follow Section 0 for continuation and final reporting.

Record concise information where applicable:

- Implemented changes.
- Verified requirements.
- Failed or blocked checks.
- Commits and branches.
- Build and release results.
- Deployment status.
- Remaining limitations.

### Automatic Compliance Maintenance

When relevant project changes occur, automatically update:

- `uads.json`
- The requirements registry.
- JSON Schema definitions.
- Validation scripts.
- Quality-gate configuration.
- GitHub Actions workflows.
- Release metadata.
- Screenshot manifests.
- Relevant documentation.

Keep these components synchronized.

Never allow the compliance manifest to become an outdated description of the project.

### Evidence Management

**Compliance must be supported by verifiable records associated with actual development and release activity.**

Where applicable, record:

- Requirement ID.
- Verification method.
- Execution timestamp.
- Source commit.
- Target platform.
- Environment.
- Verification result.
- Evidence location.
- Relevant CI execution identifier.

Avoid unnecessary duplication of large reports or binary artifacts inside the repository.

Use GitHub Actions artifacts or an appropriate authorized storage mechanism for generated reports.

Do not expose sensitive data through publicly accessible compliance evidence.

### Compliance Status

Every relevant requirement must distinguish:

- **Pending** — Verification has not been completed.
- **Passed** — Relevant verification succeeded.
- **Failed** — Verification was executed and failed.
- **Blocked** — Verification cannot proceed because of a documented limitation.
- **Not Applicable** — Applicability was evaluated and justified.
- **Waived** — A valid authorized exception applies.

Do not mark a requirement as passed solely because its implementation exists.

Do not treat missing tests or unavailable infrastructure as proof of compliance.

### Continuous Compliance Reports

Record concise compliance evidence after significant verification operations. Consolidate reports across related work where appropriate. Recording or publishing a compliance report is a progress checkpoint. Continue with the next actionable item under Step 7.

Recommended location:

`docs/reports/compliance/`

Reports should contain:

1. Project identity.
2. UADS version.
3. Source commit.
4. Relevant requirements.
5. Verification results.
6. Failed checks.
7. Missing evidence.
8. Approved exceptions.
9. Remaining work.
10. Actual build, release, or deployment status where applicable.

Use machine-readable output alongside human-readable reports when beneficial.

### Automated Recovery

**When a compliance problem is discovered, the AI agent must attempt safe, authorized remediation instead of immediately delegating ordinary repair work to the user.**

For example:

**Example 1 — Missing Test Script**

If CI expects `npm run test:ci`, but the script does not exist:

1. Inspect the project's testing framework.
2. Create the appropriate script.
3. Configure the test runner.
4. Implement meaningful tests where necessary.
5. Execute the checks.
6. Update the workflow.
7. Verify the correction.

Do not simply remove the failing CI step.

**Example 2 — Outdated Release Screenshots**

If a new application feature changes the interface:

1. Identify affected screenshots.
2. Activate isolated sample data.
3. Render the actual application states.
4. Capture available supported device variants.
5. Update relevant assets.
6. Verify references.
7. Record any unavailable captures accurately.

Do not ask the user to manually collect screenshots when supported automated capture tools are available.

**Example 3 — Failed Distribution Update**

If GitHub Release publication succeeds but AltSource synchronization fails:

1. Preserve successful artifacts.
2. Record the partial release state.
3. Inspect the distribution failure.
4. Correct the configuration or metadata issue.
5. Retry the failed stage.
6. Validate the updated installation source.
7. Mark the release verified only after successful recovery.

Do not rebuild the entire application unnecessarily.

### Recovery Boundaries

Automatic remediation must remain safe.

The agent must not:

- Delete production data without authorization.
- Rewrite shared Git history without approval.
- Force-push rewritten commits without authorization.
- Expose secrets.
- Bypass security controls.
- Publish through unauthorized channels.
- Introduce unexpected paid infrastructure.
- Make private repositories public.
- Claim unexecuted operations succeeded.

When a required action genuinely needs additional authorization, request it precisely.

Continue independent safe work where possible.

### No Unnecessary User Intervention

**The user must not be expected to manage the compliance system manually.**

Do not routinely ask the user to:

- Create a UADS manifest.
- Fill out compliance fields.
- Create a requirements registry.
- Write validation scripts.
- Configure CI workflows.
- Update release metadata.
- Regenerate screenshots.
- Run ordinary tests.
- Maintain compliance documentation.
- Retry routine failed distribution steps.

Perform these actions automatically whenever tools, permissions, and authorization permit.

If a task cannot be completed because a required capability is unavailable, explain the specific limitation and leave a clear, recoverable state.

Never replace real execution with fabricated results.

### Applicability to Existing Projects

These requirements apply to:

- New applications.
- Existing applications.
- Libraries and shared modules.
- Backend services.
- Websites and PWAs.
- Desktop applications.
- Mobile applications.
- Hybrid projects.

Apply only the requirements relevant to the project's actual functionality and the existing UADS applicability rules.

Do not introduce unnecessary functionality merely to make a compliance checklist longer.

Do not automatically modify unrelated repositories during a task focused on one project.

### Final Autonomy Principle

**The AI coding agent is responsible for implementing and maintaining the compliance infrastructure, not merely describing how the user could implement it.**

A UADS development task is not complete merely because the agent has provided instructions, scripts, or configuration examples.

Where authorized and technically possible, the agent must create the required files, integrate them into the real repository, execute verification, repair failures, and report the observed results.

The user should only need to define what application they want and authorize genuinely sensitive operations when required.

**The ultimate objective is a self-maintaining development ecosystem in which UADS requirements are automatically interpreted, implemented, validated, documented, and enforced throughout the entire application lifecycle, with minimal user intervention and no false claims of completion.**

## 51. Verification and Completion Evidence

Plan the full authorized scope before implementation. Identify dependencies, independent work, and acceptance criteria. Distinguish implementation, validation, and authorized release or deployment work. Use focused checks during development and broader regression checks after meaningful batches. Repair failures and verify integrations.

Mark an item **Verified** only after its required checks succeed. Record the tested behavior and relevant platforms, regression coverage, documentation updates, and build or runtime evidence. Web checks do not establish native behavior. If hardware, services, credentials, or authorization are unavailable, record the exact unverified operation and complete unaffected work under Section 0.

## 52. Persistent Development Queue

For substantial assignments, keep an ordered ledger in `docs/ACTIVE_TASKS.md`. A machine-readable companion at `config/uads-task-queue.json` is optional. Track a stable ID, original request, creation order, priority, dependencies, state, next action, implementation and commit references, verification results, and specific blockers. Keep history for completed, superseded, and explicitly canceled items.

Use **Queued**, **In Progress**, **Implemented** (verification remains), **Verified**, **Blocked**, or **Failed**. Revisit blocked items when their dependency becomes available. Correct and reverify failed items when actionable. Preserve completed work and any available evidence.

Use first-in, first-out ordering by default. Append new requests and finish active work first where practical. Reorder for explicit user priorities, critical security or data-integrity issues, prerequisites, meaningful related batches, or a genuine blocker. Document meaningful ordering changes.

For example, append journaling prompts behind native tabs already in progress. If Android signing is blocked, record that signing limitation and proceed with independent onboarding or screenshot tooling. Apply Section 0 before sending a final response.
