# X-Center ID operations checks

The appliance operator owns response to these signals. `production-readiness.sh` performs deployment checks. The snapshot timer is scheduled. Neither constitutes continuous paging or a complete external uptime monitor.

| Signal | Trigger | First action |
| --- | --- | --- |
| Public routing | Wrong `revision.txt` or two consecutive failed discovery checks | Compare public HTTPS and the intended loopback process with the forwarded issuer headers. Follow the [switch procedure](XCENTER_ID_PRODUCTION.md#operator-staged-cutover). |
| Authorization | Anonymous account files return data, or a DAV collection omits its challenge | Treat unexpected access as critical. Stop the affected switch and restore the known-good route. |
| Database backup | A failed service exit, no verified receipt in 26 hours or a checksum mismatch | Inspect both mounts, locks and the last good receipt. After 48 hours the readiness check rejects a stale snapshot. |
| System volume | Less than 1 GiB available or insufficient free space for a pending package plus that reserve | Check the Docker runtime, inactive downloads and previous revisions without pruning active layers. |
| Data volume | Less than 2 GiB plus the size of the live SQLite and WAL files, or less than seven days of measured growth above that floor | Reserve room for a backup and isolated restore before a release. Preserve verified recovery copies. |
| Memory and load | Repeated out-of-memory events, growing memory pressure, persistent swap I/O or breached [workload budgets](../../config/performance-budgets.json) | Separate client traffic, conversion queues, preview memory and background transfers. Reproduce in a separate fixture before changing concurrency. |

## Read-only checks

Use `df -Pk /var/lib /srv/xcenter/data`, `df -Pi`, `systemctl list-timers xcenter-id-backup.timer`, and `systemctl show xcenter-id-backup.service -p Result -p ExecMainExitTimestamp`. Inspect the receipt's database count and creation time, then [restore to scratch](DISASTER_RECOVERY.md). Check pressure through `/proc/pressure` and the serving container's memory counters. Swap occupancy by itself does not show active swapping.

For public health check `revision.txt`, issuer identity and S256 support in the OpenID configuration, anonymous file rejection and both DAV redirects followed by their unauthenticated challenges. These probes cannot establish a real user's ability to enroll a device. Establish client compatibility separately.

Keep reports to revision, method category, response class, duration, counters and timestamps. Do not retain tokens, account identifiers, query strings, message bodies, resource names or private sample data in diagnostics. [Incident handling](INCIDENTS.md) covers escalation and follow-up.
