# Java test coverage

The ERP Maven build uses the JaCoCo Java agent (0.8.12) to collect bytecode execution data during tests and generate an HTML, XML and CSV coverage report. Coverage measures which executable lines, instructions and branches were exercised; it does not prove correctness or substitute for integration/acceptance tests.

## Reproduce

From the repository root with a **JDK 21** (including `javac`) and Maven:

```bash
mvn -B -f erp/pom.xml clean verify
```

This runs the default Java tests. With Docker available, include the PostgreSQL Testcontainers integration profile:

```bash
mvn -B -f erp/pom.xml -Ppostgres-it clean verify
```

The same JaCoCo execution-data file is appended to across the unit and integration test JVMs. The `verify` phase generates the report at `erp/target/site/jacoco/index.html`; machine-readable reports are `jacoco.xml` and `jacoco.csv` in the same directory. Run `clean` before an independent measurement to discard stale execution data. Generated reports are not committed.

The [Java integration workflow](../.github/workflows/java-integration.yml) runs the full profile using JDK 21 and publishes the report from `erp/target/site/jacoco/` as the **java-jacoco-report** Actions artifact. Open the artifact from a completed workflow run, extract it, and open `index.html`. If report generation is blocked by a preceding failure, the upload step warns about missing files.

## Interpreting the results

Unit-only and full-profile results may differ. The report covers Java application code; Python and TypeScript have separate test suites. There is deliberately no artificial coverage threshold: review untested high-risk business rules, error/retry branches and authorization decisions first, and establish a justified baseline before imposing a gate.

Coverage is configured but no percentage is quoted here until a run with the full required toolchain produces a report. A local JRE without `javac` cannot compile the application; the Docker-based integration tests also require a working Docker engine. Check the CI result and artifact rather than inferring coverage from the number of tests.
