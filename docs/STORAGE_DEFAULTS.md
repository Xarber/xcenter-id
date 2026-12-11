# Default storage limits

Administration → Storage defaults has separate settings for account capacity and app service storage. Account capacity includes data saved inside the account's app containers. An app service limit applies to its app-owned database and files.

- **New only** updates the starting quota for newly created accounts or newly registered apps. Existing limits remain in their current cohort.
- **New and existing without a custom limit** updates all inherited quotas. A manually entered value is custom even when it equals the previous default.
- **Reset to default storage limit** removes the custom override, adopts today's default and makes the account or app eligible for later bulk default changes. A later new-only change leaves the reset entry's effective limit in place.

Defaults accept 1 MiB through 100 TiB in bytes. Reducing a limit preserves stored data. An over-quota account or app must free space before adding data. Limits are logical quotas.

The following endpoints use an administrator dashboard session. Writes require recent identity confirmation.

| Action | Request |
| --- | --- |
| Read or set the current account default | GET or POST `/account/admin/storage-defaults` |
| Read or set the app service default | GET or POST `/account/admin/service-storage-defaults` |
| Set a custom account limit | POST `/account/admin/storage` with `{username, capacity}` |
| Reset an account limit | POST `/account/admin/storage` with `{username, reset: true}` |
| Set or reset an app service limit | POST `/account/app-storage/{registrationId}` with `{action:"capacity",capacity}` or `{action:"reset-capacity"}` |

For either global default, POST takes `{capacity, scope}`, where scope is `"new"` or `"inherited"`. The response is `{capacity}`. Existing account overrides already have dedicated rows. Historical service overrides use the stored value and admin audit events to identify manual edits during migration.
