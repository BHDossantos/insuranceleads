# Thrust native build review

The native Expo foundation is in `mobile/` on the mobile feature branch. Its current screen is a scaffold, not quote intake, authentication, licensed-agent routing, or the web product. No live endpoint is configured or called by this workflow.

When a maintainer opts in with the repository variable `THRUST_NATIVE_BUILD_CI_ENABLED=true`, the GitHub workflow compiles an Android internal test APK and an unsigned iOS simulator app. PRs changing mobile sources run it after opt-in. The daily/live site and signing are not modified; the workflow has no secrets, EAS submission or store steps. Verify artifact install and launch before claiming mobile readiness. Use the resulting lockfile to pin dependency resolution before promoting this draft; the foundation didn't have a mobile lockfile. Do not treat the registered identifiers as released app listings.

Before implementing customer flow, verify the approved hosted environment and server API contract, licensed states and destinations, two separate consent states, deduplication and truthful notification status using synthetic staging data. No customer data, sends or live policy quotes for build tests.
