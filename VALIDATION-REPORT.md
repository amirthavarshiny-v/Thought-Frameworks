# Validation report

Validation performed on the rebuilt source package in the available Linux build environment on 2026-12-15.

## Passed

- Python syntax compilation: dashboard, Test Scenario, and Test Case backend source trees.
- Dashboard backend test suite: **35 passed**.
- Shared frontend TypeScript project build check (`tsc -b`): passed.
- Authentication backend JavaScript syntax checks (`node --check`): passed.
- JSON parsing for both npm manifests and package-lock files: passed.
- Frontend API routing review: login, dashboard, Test Case, Test Scenario, and Jira calls use the shared Vite proxy; no hard-coded old LAN IPs remain in the active frontend source.
- Package source does not include private `.env` files, virtual environments, or `node_modules`.

## Not fully verified in this environment

- The Vite production bundle could not be completed here. The uploaded dependency tree was built for Windows, while this validation container is Linux; Rollup's Linux optional native package was absent. TypeScript checking completed successfully before the platform-specific bundler step failed. On Windows, the installer uses `npm ci` to install the platform-matching optional package from the lockfile.
- Live startup of the three Python APIs and the Express API was not completed here because this container does not have the complete Python service dependencies and a local MongoDB server configured for the package.
- Gemini generation, Jira OAuth, and TestRail export require the user's own API credentials and external network access, so those account-dependent flows cannot be certified by static checks.

The root `check-health.ps1` verifies the five HTTP services plus MongoDB after local startup. A successful health check confirms process availability, not the validity of third-party credentials.
