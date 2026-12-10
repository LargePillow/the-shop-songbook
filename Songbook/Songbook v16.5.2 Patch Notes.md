# The Shop Songbook | v16.5.2
**Release date:** To be announced  
**Status:** Draft release notes

## What's New
### Faster Notifications
- Improved notification loading so the notification bell can show its status sooner, with background preloading and reuse of recently retrieved information where available.
- Reduced unnecessary waiting when opening the notification inbox or returning to it.
- Improved the responsiveness of notification counts and status updates.

## Performance Improvements
- Reduced repeated notification requests by reusing recently loaded results instead of always starting a new request.
- Improved loading-state handling so notification information can remain available while newer data is retrieved.
- Refined the frontend notification flow to make common interactions feel more immediate, especially on repeat visits.

## Reliability & Stability
- Strengthened notification delivery monitoring with recorded Email and Broadcast worker heartbeats.
- Added visibility into successful runs, failures, execution durations, and consecutive failure counts for troubleshooting.
- Continued safeguards for queued notifications, including duplicate prevention, retry/recovery handling, and respect for notification preferences.
- Preserved existing Songbook features and profile-specific notification behavior while improving responsiveness.

## Behind the Scenes
- Improved diagnostic visibility for scheduled notification processing without requiring the diagnostic itself to send emails or modify queue records.
- Retained separate in-app notification and email-delivery behavior, including users' selected email and digest preferences.

## Release Notes
- This update focuses on notification responsiveness, efficiency, and reliability rather than visual changes.
- Final live regression testing and release approval remain pending. Performance gains should be verified in production rather than presented as measured benchmarks.
