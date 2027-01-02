# Changelog

Changes here describe the local portfolio application's capabilities, not a production deployment. This log will track released snapshots using [Semantic Versioning](https://semver.org/).

## Unreleased

- Procurement workflow from validated sales imports and forecast evaluation through purchase review, human approval, outbox delivery, goods receipts and audit.
- Industrial ERPNext draft-order adapter with stable correlation/idempotency checks; local sandbox remains the default.
- Ingredient-demand planning and restaurant-branch inventory, supplier comparison and guided procurement; supplier selection and automatic external gastronomy order transfer are not implied.
- Procurement dashboard with time-window reporting, warning indicators and export.
- Optional AI assistance using local Ollama or explicitly enabled NVIDIA endpoint for supported reviews; the underlying quantities and approvals remain governed by the application.
- Synthetic rolling-origin forecasting benchmark and reproducible MAE/WAPE report (Markdown and JSON).
- Java line/branch coverage report configured through JaCoCo and uploaded by the CI workflow.

## Release procedure

1. Finalize scope, verify that documentation and demo assets match the reviewed commit, and move the relevant entries from **Unreleased** into a dated release section.
2. Run the existing `verify.yml` workflow (stack, forecast, API, browser and recovery tests) and `java-integration.yml` workflow (Java unit/PostgreSQL integration tests). Inspect the benchmark and coverage artifacts. Report any unexecuted tests explicitly.
3. Review the diff for secrets, external endpoints, personal data and stale documentation. The repository's default credentials and data are for local demo use only.
4. Choose the next unused semantic-version tag. For pre-1.0 snapshots such as `v0.2.0`, use an appropriate minor or patch increment; confirm no existing matching tag with `git tag --list`.
5. On the reviewed commit, create and publish the annotated tag and create a GitHub Release from that tag. Example (replace with the actual next version; do **not** run these commands against an unreviewed branch):

   ```bash
   git tag -a v0.2.0 -m "SupplyChain AI portfolio snapshot"
   git push origin v0.2.0
   gh release create v0.2.0 --verify-tag --title "SupplyChain AI v0.2.0" --notes "Local portfolio snapshot; see CHANGELOG.md for scope and limitations."
   ```

The Java and forecasting service versions are component versions; the GitHub tag versions the whole repository. No completed release is claimed by this procedure. The changelog and CI evidence should accompany the actual tagged snapshot.
