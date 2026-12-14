# Code signing policy

**Status:** preparation in progress. TOM-BOLA has not yet been accepted by SignPath Foundation. No TOM-BOLA installer is currently signed with a SignPath certificate. Until acceptance and configuration are complete, Windows installers are distributed unsigned.

**Planned service:** Free code signing provided by SignPath.io, certificate by SignPath Foundation.

## Scope of signing

If the project is accepted, the signing scope will be limited to TOM-BOLA release artifacts built from this repository by its reviewed GitHub Actions workflows. The intended Windows release artifact is the TOM-BOLA x64 NSIS installer and the TOM-BOLA executable produced by the same build.

Third-party binaries and libraries will not be signed with the project's certificate. They will retain their own signatures, if any. The project will not submit binaries built outside the repository's controlled release workflow.

## Team roles

The current repository history identifies [Masonotarianni](https://github.com/Masonotarianni) as the active source-code contributor and maintainer. For the current single-maintainer setup, the intended roles are:

- **Authors:** Masonotarianni — source-code changes and release preparation.
- **Reviewers:** Masonotarianni — review of contributions from people who do not have direct commit privileges.
- **Approvers:** Masonotarianni — manual approval of each release-signing request.

This is a single-maintainer arrangement; any additional team member who receives one of these roles must be added to this policy first. Every listed team member must have multi-factor authentication enabled for GitHub and SignPath before signing is activated. Each release-signing request will require manual approval.

## Build origin and release controls

- Source repository: https://github.com/Masonota/TOM-BOLA
- Release builds must be produced by GitHub Actions from reviewed source code in this repository.
- The release workflow and all build scripts are part of the repository and are subject to review.
- Release signing must use SignPath trusted-build verification and origin verification, restricted to the designated release branch/tag policy.
- Product name and product version metadata must be consistent across the signed artifacts.
- No manually built or externally supplied executable will be submitted for signing.

## Privacy and network activity

The desktop application does not request an account and does not include telemetry, analytics, crash reporting or automatic update functionality. The reviewed HTML application source contains no network API calls or local/session storage. It includes external hyperlinks; a network connection to the linked site occurs only if the user chooses to open one.

**This program will not transfer any information to other networked systems unless specifically requested by the user or the person installing or operating it.**

This statement describes the application source currently reviewed. It does not replace the privacy notices of external websites opened by the user or of the operating system and runtime components.

## Installation, system changes and removal

- **Windows:** the installer includes the Microsoft Edge WebView2 offline installer. If a compatible WebView2 Runtime is not already available, the installer may install it. The WebView2 setup is configured to display its own installation interface rather than run silently. WebView2 is a Microsoft runtime that can also be used by other applications; removing TOM-BOLA does not necessarily remove WebView2.
- **Windows removal:** uninstall TOM-BOLA from Windows Settings → Apps → Installed apps (or the equivalent Apps & Features page).
- **macOS:** install by dragging TOM-BOLA to Applications. To remove it, quit the application and move TOM-BOLA from Applications to the Trash.

The installer must not make unrelated system-configuration changes. Any future installer behavior that changes this statement must be documented before release.

## Third-party components

The embedded Lato Black font is distributed under SIL Open Font License 1.1; its copyright notice and license are reproduced in [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md) and [LICENSES/OFL-1.1.txt](./LICENSES/OFL-1.1.txt). Rust dependency license checks are run by the repository's license-audit workflow. Each third-party component remains subject to its own license.

## Reporting

To report a concern about a release, its provenance, signing, or privacy behavior, open an issue in the [TOM-BOLA repository](https://github.com/Masonota/TOM-BOLA/issues).
