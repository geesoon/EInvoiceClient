# Dependency and license review

Review date: 2026-12-28

This is a local inventory of the committed npm lockfile and installed package metadata. It is not legal advice, a software bill of materials, or a guarantee that upstream package metadata is complete or accurate.

## License inventory

The lockfile contains 969 versioned package entries across the root project and workspaces. Installed package manifests declare licenses for 822 entries; lockfile metadata supplies the declaration for another 145. The two entries without a package-level license declaration are the private `apps/admin` and `apps/gateway` workspaces; the repository root declares `GPL-3.0-only`.

The declared dependency licenses are predominantly MIT (814 entries), ISC (63), BSD-3-Clause (26), Apache-2.0 (23), and BSD-2-Clause (11). Other declared identifiers include MPL-2.0, BlueOak-1.0.0, CC-BY-4.0, 0BSD, MIT-0, and multi-license expressions. These counts include development and transitive dependencies.

Five installed packages declare a multi-license expression. Two offer a GPL alternative and their checked-in license files also include a permissive option:

- `jszip@3.10.2`: MIT or GPL-3.0-or-later. Its installed `LICENSE.markdown` includes both texts and permits choosing MIT.
- `node-forge@1.5.0`: BSD-3-Clause or GPL-2.0. Its installed `LICENSE` includes both texts and recommends the BSD option.

The other multi-license expressions are `@bufbuild/protobuf` (Apache-2.0 and BSD-3-Clause), `pako` (MIT and Zlib), and `type-fest` (MIT or CC0-1.0). Keep the complete expressions in generated notices instead of reducing them to one identifier.

No dependency in the local inventory declared an AGPL, SSPL, BUSL, non-commercial, or unlicensed-only expression. This screening does not replace review of license texts, notices, source distribution, or the repository's GPL obligations.

## Supply-chain checks

- `package-lock.json` pins resolved package versions and integrity hashes; use `npm ci` for reproducible installation.
- Run `npm run review:licenses` to reproduce the local counts and identify packages with undeclared or multi-license metadata.
- The CI workflow runs `npm audit --audit-level=low` and fails on reported findings.
- The last successful online audit recorded for this workspace reported zero vulnerabilities. A fresh audit on 2026-12-28 could not reach `registry.npmjs.org` because network name resolution failed, so advisory status was not refreshed in this review.
- CI builds the gateway container and checks `/health`. A local Docker daemon was unavailable during this review, so the image could not be built locally.

## Release follow-up

Before distribution, generate notices from the exact release lockfile and have the project maintainer review the applicable obligations for the root GPL-3.0-only project and included runtime dependencies. Re-run the online audit and dependency inventory in connected CI immediately before release. This inventory does not assess maintainer health, repository provenance, typosquatting risk, vulnerability exploitability, or transitive source-code obligations.
