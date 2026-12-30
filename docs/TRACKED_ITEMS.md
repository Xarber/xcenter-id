# Tracked items

On Home, open **Tracked items**. Add an item manually or connect an app that reports updates. Select an item to edit its details, review earlier updates, share with a friend or configure alerts. A location is a reported observation. This feature never starts continuous device tracking.

## App access

Use a signed-in user token. Request the narrowest applicable permissions during authorization.

| Permission | What it allows |
| --- | --- |
| `tracked_own` | Create, read and update the calling app’s items in this account. |
| `tracked_read` | Read current and historical details for individually approved sources. |
| `tracked_write` | Update approved sources with `tracked_read` and per-source write approval. |
| `tracked_read_all` | Read across the account, including manual items and their history. |
| `tracked_write_all` | Update across the account with `tracked_read_all`. |

For selected sources, open **Permissions → receiving app → Data this app can access**. Under each source, turn on **Read tracked items** and, if appropriate, confirm **Update tracked items**. X-Center ID is the source for items added manually. You can also edit the same grant in **Permissions → source app → Data shared from this app**. Reading includes location and history. Turning off updates keeps read access. Turning off reading removes both for that source.

The receiving app must first request the matching sign-in scopes. Each source switch is off until explicitly approved. Account-wide grants apply independently. To stop all access, also check **Sign-in permissions** on the receiving app. Source trust rules still apply. The private dashboard controls are unavailable to app tokens. The existing user SDK methods and stored approvals remain valid.

## User API

```js
const { id, revision } = await user.trackedItems.create({
  name: "Bike", icon: "bicycle", battery: 62,
  location: { latitude: 45.46, longitude: 9.19 },
  fields: [{ label: "Locked", icon: "key", value: true }]
});
const { items } = await user.trackedItems.list();
await user.trackedItems.update(id, revision, { battery: 57 });
const { history } = await user.trackedItems.history(id);
```

Swift, Kotlin and Dart expose `trackedItems()`, `trackedHistory` and `saveTrackedItem`. Omit ID and revision to create. Decode the returned JSON bytes. Never put a service secret in an app.

- GET `/v1/tracked-items` returns `{items}`. Each item includes id, client (original container), revision, actor (last writer), updated (server time in milliseconds) and data.
- GET `/v1/tracked-items?id=UUID&before=REVISION` returns `{history}`, newest first, up to 50 full snapshots. Omit before initially. For the next page use the last revision as the exclusive boundary.
- POST `/v1/tracked-items` accepts JSON `{"action":"save","data":{"name":"Bike"}}`. Returns `{id,revision}` with 201. For updates add id and revision at the top level, and send changed fields in data. Success returns 200. The server routes by account and item ID, preserving the original container. Omitted properties remain unchanged. Arrays replace the previous array. A 409 can indicate a stale revision or insufficient storage. Check the error before retrying.
- Name and field labels take up to 100 characters. Battery is 0–100 percent. Supply both decimal coordinates or clear location with null. Battery can also be cleared with null. Supply up to 32 fields with a label, icon and boolean, finite number or text value up to 500 characters. Supported icons include cube, bicycle, car, headset, key, bag, phone-portrait, watch, location, speedometer, thermometer, battery-half and information-circle.

## Privacy and alerts

The server encrypts full snapshots with AES-GCM, binding each to its owner, source, item ID and revision. History counts toward account storage. Unlinking the source removes its items, history and related grants. The dashboard shares only the latest details, including location and custom fields, with selected current friends. Friendship removal disables access. Friends receive no write access or history. Opening an external map sends the coordinates to the map provider.

Low battery triggers when a reading enters the range at or below 20%. Update alerts can cover one or three updates, one hour, three hours, one day or indefinitely. Each device needs notification permission. Web Push uses a generic message without coordinates. Mobile refresh uses a revocable session-bound ticket limited to checking for pending alerts. Background scheduling depends on the OS. Checks can be delayed, multiple events may be combined and acknowledgment is account-wide. Do not rely on alerts for emergency monitoring.

Source apps’ existing cross-app trust restrictions apply even to global grants. An app cannot change an item’s source or rewrite earlier revisions. A revoked source grant takes effect on the next request unless the recipient has a separate global grant.

Under **Settings → Account notifications**, independently enable new friend requests and changes to connected apps. A background alert opens no approval action. Review requests inside the authenticated dashboard. On mobile, scheduling currently follows the last account that enabled background alerts on that device.

Changing the low-battery switch alone preserves the update window, remaining count and pending acknowledgments. The account manager passes lowOnly with its alerts change. This is a first-party setting. Responses for a previously selected item's history are discarded when changing items.

## Dashboard locations

Home shows a shortcut with item names. Open **Tracked items** in the sidebar or visit /items. Choose **Add item** or select an existing pin or row, then choose **Mark as here**. Confirmation requests a single foreground location. Save publishes the point to item history under existing grants. Cancel discards the draft. Clear location removes the current point on Save. Previous observations remain in history. Existing friends with sharing enabled can see updated details. Coordinate typing is no longer required.

The mobile location request needs an updated native module and foreground permission. iOS uses MapKit. Android, desktop and web render visible [OpenStreetMap tiles](https://operations.osmfoundation.org/policies/tiles/) with attribution. The tile service sees which map area is visible. The client places the pins and pictures locally. No item labels, photos or exact coordinate parameters go to the tile service. Mark as here asks for confirmation before requesting the current location. Battery values come from the connected app. Cross-app access groups read and update switches by source. No map request is made from the offline view. Desktop geolocation is restricted to the main account window's /items route and depends on system support.

Device integration remains an investigation. The current app contract can publish observations using tracked_own or a separately approved source. No pairing secrets should enter item fields or history. For a future connector, prefer an OS-managed bond and explicit per-device approval. Require confirmation of the accessory identity before associating a nearby phone position with it. An app-specific encrypted accessory protocol needs a vendor-supported delegated session or companion app. No generic credential transfer or automatic location reporting has been implemented.

## Dashboard changes on testing · 23 December 2026

The owner can choose **Remove item** and confirm permanent removal. The authenticated dashboard posts `{action:"remove", id, revision}` to `/account/tracked-items`. A changed revision returns 409. Successful removal clears that item's history, current photo, sharing and alerts together. Other tracked items and app-wide grants remain intact. Neither friends nor app tokens can remove items.

The dashboard groups sharing separately. Enabling Notifications starts with one update. The frequency picker and the independent low-battery switch appear when notifications are enabled. The browser test covers the frequency picker, sharing and confirmed removal. Installed notification delivery still needs device testing.

Dashboard saves can include an optional top-level `photo` containing a cropped JPEG in base64, at most 45,000 characters and 262,144 decoded pixels. Omitting it preserves the photo. Sending null clears it. The API strips metadata, crops to 128 × 128 and stores a single encrypted image against the owner, source and item, charged to account storage. The current photo is visible to the owner and current friends with access to that item. App tokens and history responses receive no photo. The offline snapshot retains only the owner's items. Choose the camera icon when adding or editing an item to select a photo. Choosing **Use icon instead** removes the photo on save.

The shared map and the list select the same detail panel. Item options include editing and confirmed removal for owners. Shared items are read-only. Rows without coordinates stay in the list. When offline, only the owner's saved details appear and the dashboard makes no map requests. On iOS the updated XIDItemMap module draws MapKit annotations and reports selection. Web, desktop and Android use the shared map with pan, zoom and fit controls. Pins at a shared location fan out in screen space on both map implementations. Their coordinates stay unchanged. Very crowded groups remain selectable in the list. App badges use the current registry artwork. The dashboard hides the secondary sharing and history controls until expanded.

## Current readings and capacity

A derived SQLite row per owner, item ID and source app counts readings and their encrypted payload bytes. History inserts, deletes and updates maintain the projection in the same transaction. On first open, an earlier database builds it from existing readings. Losing a trigger causes a rebuild on reopen. Photos can change independently and contribute their current size exactly once. Historical and rollback versions of the application keep writing the original tables.

The projection supplies candidate IDs only. The reader fetches the latest original row using the owner, item and revision index, checks the current source app against the caller's grants, and authenticates the payload before returning it. No locations or plaintext are copied into the index. Polling seeks the last revision of each subscribed item. The 50-reading history pages and all SDK responses are unchanged.

Run `node services/api/scripts/measure-tracked-history.mjs` to time quota and list requests for eight synthetic items and 50,000 readings. On an isolated, opened database copy, `node services/api/check-app-storage.mjs /path/to/copy/app-data.sqlite` compares the derived rows to original records in both directions. The read-only, pre-migration check accepts a completely absent old projection but rejects a partial one.

### Account switches and saved settings

Opening Settings reads `GET /account/tracked-items?view=notifications` once for the signed-in account. The server returns its owner ID, two explicit booleans in `preferences` (`friends` and `apps`) and the current public push key. A change posts `{owner, action:"account-alert", kind, enabled}` to that same view with the usual dashboard write checks. The response is the updated pair of switches. This route does not mark events as delivered. Normal map visits, notifications and generic app access keep their existing routes.

A previous provider can return the full listing. Only a live response may supply its enabled event kinds. The saved Settings snapshot contains the owner and the two booleans only. Opening Settings never needs to retrieve friends, locations, notification counts or history from a current server. Until a fresh read succeeds, switches stay read-only. Missing values offer a retry when connected.

### Incoming shares under load

The dashboard uses an index on the recipient column of `tracked_shares` to fetch incoming candidates. Each request still resolves current friendships and requires both the original relationship ID and its sender before opening a location or photo. The server discards the lookup after the response. A user with no active friends needs no incoming query. Older databases add this index when tracking opens. Plan extra disk space and allow for the initial index build on a large database. No reading or permission is rewritten.
