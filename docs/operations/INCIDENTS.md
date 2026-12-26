# Production incidents

**Critical** covers confirmed unauthorized access, serious data loss and complete outage. **High** covers a missing recovery path, major feature outage or a material privacy regression. **Moderate** covers partial, recoverable degradation. **Low** covers cosmetic defects. Escalate critical and high incidents to the appliance operator immediately. Preserve only the evidence needed to establish scope, triggering change, timing and recovery.

For an outage, establish the last correct revision, stop further promotion, protect the data paths and restore the last validated route. For capacity pressure, check the system disk and the data mount independently. Verify backup age and immutable copies before touching retired data. Before any destructive recovery obtain the appropriate authorization. Follow the [restore procedure](DISASTER_RECOVERY.md). Validate the public result and record a regression check. Review [thresholds](MONITORING.md) after each incident.

## 25–26 December 2026 · Backup interrupted by system disk exhaustion

A full system volume blocked Docker from creating the isolated backup container while the separate snapshot destination still had space. Recovery preserved inactive package and container material before freeing space. The service gained a low-space SQLite path in `326caad`. No running application or user database was removed.

The 26 December timer fired at 03:21:13 UTC and completed successfully. A private rehearsal compared all seven source databases against restored copies with SQLite and foreign-key checks. A subsequent operation at 03:22 UTC also passed the new stored-checksum verifier. Service recovered. Remaining operational risks include system volume growth from unrelated packages and same-disk snapshot storage. [Detailed evidence](../reports/queue-2026-12-25.md).
