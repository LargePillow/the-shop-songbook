# Songbook Admin | v1.7.0
**Release date:** To be announced  
**Status:** Draft release notes

## What's New
### Redesigned Management Console
- Refreshed the Admin Console with consistent navy-and-cyan cards, spacing, typography, and responsive layouts.
- Reorganized navigation to put frequently used tools within easier reach.
- Added a mobile header and slide-out sidebar with improved menu interaction.

### Improved Overview
- Added product and backend version information, operational status, priority counts, and quick navigation actions.

### Consolidated Workspaces
- Combined Analytics, Community Insights, and Recent Activity into one reporting center with refreshed chart presentation.
- Consolidated storage health, notification delivery health, and diagnostics into System Health.
- Improved Profiles with account summaries and a searchable directory; removed obsolete avatar-approval controls from the Admin interface.
- Redesigned Needs Attention as a filterable, sortable work queue for reports, ideas, and song requests.

## Performance Improvements
- Separated Admin authorization from full dashboard loading.
- Added lightweight Overview retrieval and independent loading for Profiles, Song Requests, and Community records.
- Improved on-demand loading and short-lived reuse for System Health, Needs Attention, Analytics, Catalog, and administration tools.
- Added request deduplication, session-scoped cache invalidation, and stale-response protections.
- Preserved explicit refresh and guarded write/recovery workflows.

## Monitoring & Diagnostics
- Added Email and Broadcast worker heartbeat information to the Admin health experience.
- Added visibility into last success, last failure, execution duration, and consecutive failures.
- Improved delivery queue presentation and automatic read-only health loading when its tab is opened.

## Reliability & Security
- Preserved server-side role enforcement, session expiration, and Moderator restrictions.
- Kept management confirmations, conflict handling, and recovery safeguards.
- Completed source-level and simulated regression checks across major changes; live end-to-end release verification remains pending.

## Notes
- Songbook Admin v1.7.0 is versioned independently of The Shop Songbook v16.5.2.
- These are release-candidate notes. Do not mark the release final until deployment and live regression checks are approved.
