# X-Center ID

[Required server-managed encryption](operations/ENCRYPTED_STORAGE.md) covers persistent database pages, indexes and new backups in the current source, independently of optional client protection. Historical plaintext findings below remain relevant to old copies and to what a running server can see. Check the [release record](ACTIVE_TASKS.md) for deployment evidence.


[Shared sign-in](SIGN_IN_GROUPS.md) explains group setup, the Account Overview suggestion, first consent, in-place return and turning off suggestions.

[Production 1.20.0 and mail reader](reports/mail-reader-2026-12-30.md#production-delivery) · [1.19.0 and installed OTA recovery](reports/production-76-2026-12-30.md) · [Mobile sign-in and offline replay](reports/continuity-2026-12-30.md) · [Offline access, OTA and protection on simulators](reports/simulator-75-2026-12-30.md) · [1.18.0 deployment and build checks](reports/preview-75-2026-12-29.md) · [Current queue evidence](reports/queue-2026-12-29.md) · [1.17.0 deployment](reports/preview-74-2026-12-28.md) · [1.16.0 deployment and client evidence](reports/preview-73-2026-12-28.md) · [Capacity measurements](reports/traffic-2026-12-28.md) · [On-device release summaries](reports/local-ai-2026-12-28.md)

[Tracked items](TRACKED_ITEMS.md) covers the shared map, photo pins, item removal, permissions, history, sharing and alerts.

X-Center ID is a passkey-first identity and consent service with an Expo account manager for web, iOS, Android, macOS, Windows and Linux. The replacement API lives in `services/api` and the account manager in `apps/dashboard`. A separate preview supports synthetic data. The [legacy review](LEGACY_REVIEW.md) documents the original AuthNJS code preserved in Git history.

- [Incremental app snapshots](APP_SNAPSHOTS.md) covers developer opt-in, snapshot scope and restore behavior.
- [Photo libraries](PHOTO_LIBRARIES.md) covers photo-only folders, originals and protected previews.
- [Offline files, Music and synchronized lyrics](OFFLINE_MUSIC.md) covers downloads, playback leases and attached lyrics.
- [Secure folders](SECURE_FOLDERS.md) covers folder locks, hidden folders, credential handling and safe deployment.
- [Binary files in app storage](APP_CONTAINER_FILES.md) describes uploads, visibility, quotas and recursive folder sizes.
- [Legacy code review](LEGACY_REVIEW.md) inventories the runtime, user flows, data model, integrations and findings.
- [Replacement API](API.md) documents routes, deployment configuration and API gaps.
- [Advanced Data Protection design and pilot](ADVANCED_DATA_PROTECTION.md) describes opt-in trusted-device keys, recovery, web approval, app compatibility and the [native custody pilot](ADVANCED_DATA_PROTECTION.md#native-custody-pilot).
- [Security findings](SECURITY.md) covers file boundaries and encryption.
- [Redevelopment plan](AUTHNJS_REDEVELOPMENT_PLAN.md) describes the planned passwordless identity service, Expo SDK and data-sharing contract.
- [Dashboard development and testing](DASHBOARD.md) explains the Expo entry point, data isolation and checks.
- [Version history](../CHANGELOG.md) records the original AuthNJS and subsequent X-Center ID milestones.
- [Testing](TESTING.md) documents source checks, isolated browser verification and device coverage.
- [Native File Provider migration](FILE_PROVIDER.md) documents the requested true macOS cloud domain, signing and secure-folder constraints.
- [Desktop app and Finder access](DESKTOP.md) explains desktop previews and mounting regular account files.
- [Navigation and preferences](NAVIGATION.md) describes the sidebar, main tabs and grouped editing.
- [Hosted application data](HOSTED_DATA.md) documents private databases, recipient sharing, public flags and quotas.
- [Developer sandbox](DEVELOPER_SANDBOX.md) explains test credentials and the separate issuer.
- [Integration guide](INTEGRATION.md) covers registering apps, trust, and integrating web and Expo clients.
- [X-Center preview](XCENTER_PREVIEW.md) records how to access and roll back the deployed web shell.
- [X-Center ID integration](IDENTITY.md) covers production OIDC, developer activation and sample apps.
- [Friends and file sharing](FRIENDS.md) covers invitations, grants and revocation.
- [Support and moderation](SUPPORT.md) covers administrator actions, feedback and external intake.
- [Calendar, Reminders and Contacts](DAV.md) covers [checkable tasks in the day view](DAV.md#reminders-in-calendar), contact cards, photos, custom labels, event reminders, DAV configuration, per-collection app access and friend links. See the [1.12.0 browser checks and screenshots](reports/testing-2026-12-23.md).
- [Mail delivery and reading](MAIL.md) covers SMTP, address verification, inbox controls and formatted mail. [Reader checks](reports/mail-reader-2026-12-30.md) cover rendering and offline access.
- [Storage defaults](STORAGE_DEFAULTS.md) explains inherited quotas, manual overrides and administrator endpoints.

- [Branding](BRANDING.md) describes the original identity-card icon.
- [Monitoring](operations/MONITORING.md), [incidents](operations/INCIDENTS.md) and [database recovery](operations/DISASTER_RECOVERY.md) cover appliance checks and restore verification.
- [Active tasks](ACTIVE_TASKS.md) records current work and pending verification.
- [Publication review](reports/REPOSITORY_PUBLICATION_2026-11-19.md) records the historical cleanup, artifact audit and visibility status.
- [UADS verification baseline](UADS_REQUIREMENTS.md) describes the current manifest and quality checks.

The last tree containing the retired AuthNJS server, website and developer examples is `3bdca936ebd56fbbbce8bf169e0b5d781f860996`. The rewritten branches exclude historical account records, logs, keys and private configuration. Keep pre-rewrite clones and backups private. Use `apps/dashboard` to develop the replacement locally.


- [Library previews and incoming sharing](features/library-previews-and-sharing.md) — fullscreen viewers, native PDFs, incoming files and container mutation restrictions.


- [Library interaction fixes and cross-platform links](features/library-interactions-and-deep-links.md) — 1.9.8 library follow-up, URL protocol and callback compatibility.

- [Offline access and pending uploads](OFFLINE_MUSIC.md) describes the saved dashboard, file cache and reconnect behavior. [AUTHN-346 evidence](reports/AUTHN-346.md) distinguishes development changes from installed acceptance.
