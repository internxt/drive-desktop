# 4. Sign Windows releases from main with Azure Artifact Signing

Date: 2026-12-22

## Status

Proposed in [#1631](https://github.com/internxt/drive-desktop/pull/1631)

## Context

We used DigiCert Software Trust Manager to sign Windows releases on the release branch. GitHub Actions supplied an API key, a client certificate and its password to the runner. The release script wrote the certificate to disk and called `smctl`. The end-to-end test workflow also received those credentials even though it never signed a release.

We wanted to remove long-lived signing credentials from GitHub and keep the manual release process familiar. Signing on each release branch let us test the final installer before merging. Keeping that order would mean authorizing multiple release branches to sign as Internxt. We chose to trust one protected branch and accept that the final signed build can only be tested after the merge.

## Decision

Use Azure Artifact Signing for Windows production builds. A release engineer manually runs [Windows build release](../../.github/workflows/windows-build-release.yml) on `main`. The job skips other branches and tags. Microsoft Entra ID independently checks the repository and branch in the GitHub OpenID Connect (OIDC) token before issuing a short-lived Azure access token. A branch credential lets us keep the existing manual trigger without adding a GitHub Environment or a separate approval for each run.

### Release order

| Step | With DigiCert                                             | With Azure Artifact Signing                                                    |
| ---- | --------------------------------------------------------- | ------------------------------------------------------------------------------ |
| 1    | Create the release branch.                                | Create the release branch.                                                     |
| 2    | Test the unsigned build on the release branch.            | Test the unsigned build on the release branch.                                 |
| 3    | Build and sign on the release branch.                     | Merge the release branch into `main`.                                          |
| 4    | Test the signed build.                                    | Run **Windows build release** on `main` to build and sign.                     |
| 5    | Publish on GitHub and through the other release channels. | Test the signed build from that run.                                           |
| 6    | Merge the release branch into `main`.                     | Publish the tested artifacts on GitHub and through the other release channels. |

Merging does not publish a release. The workflow uploads the installer, its `.blockmap` and `latest.yml` together as `signed-windows-build`. Check the run's commit SHA against the intended release before testing. Publish the exact files from that run. Rebuilding from a newer `main` can include changes the team has never tested.

### Signing order

We keep the existing packaging order in [sign.ps1](../../release/sign.ps1) so that changing providers does not also change how electron-builder assembles the installer.

1. Sign the Explorer extension, `internxt_context_menu.dll`, and its host, `internxt_context_menu_host.exe`.
2. Read the full certificate subject from the signed DLL and use it as the MSIX manifest publisher. Windows requires an exact match. Package the extension without recompiling the signed binaries, then sign `InternxtContextMenu.msix`.
3. Run `electron-builder build --publish never` and sign the resulting `Internxt-Setup-<version>.exe`.
4. Recalculate the signed installer's SHA-512 digest and update both `sha512` entries in `latest.yml`.

For each file, [sign-artifact.ps1](../../release/sign-artifact.ps1) calls Windows SignTool with the Microsoft Artifact Signing client and requests an RFC 3161 timestamp. The job stops if signing or verification fails, including a missing timestamp. Azure [rotates certificates daily](https://learn.microsoft.com/en-us/azure/artifact-signing/concept-certificate-management). A trusted timestamp keeps the signature verifiable after the signing certificate expires.

### Where to maintain access

- **GitHub Actions.** The job requests an OIDC token with `id-token: write`. The `azure/login` step uses repository variables `AZURE_CLIENT_ID`, `AZURE_TENANT_ID` and `AZURE_SUBSCRIPTION_ID` to select the Entra application, directory and subscription. No client secret is needed.
- **Microsoft Entra ID.** The app registration `github-internxt-drive-signing` trusts the GitHub issuer `https://token.actions.githubusercontent.com` with audience `api://AzureADTokenExchange` and subject `repo:internxt/drive-desktop:ref:refs/heads/main`. Check the [OIDC subject](https://docs.github.com/en/actions/reference/security/oidc) if the repository, branch or token format changes.
- **Azure Artifact Signing.** [azure-signing.json](../../release/azure-signing.json) points to the `InternxtDrive` account in North Europe and its `windows-app` Public Trust profile for `INTERNXT UNIVERSAL TECHNOLOGIES SL`. The application's service principal needs the [Artifact Signing Certificate Profile Signer role](https://learn.microsoft.com/en-us/azure/artifact-signing/tutorial-assign-roles). Prefer assigning it at the profile scope.

## Consequences

**Signed testing happens after merge.** If signing or testing fails, withhold publication. If the code needs a fix or a revert, merge it into `main` through review. Run the workflow again and test the new artifacts before publishing.

**Test the upgrade from DigiCert.** Before publishing the first Azure release, test a clean install and an automatic update from a DigiCert-signed version. Check the publisher and the Explorer context menu in both cases. The existing process generates the `.blockmap` before signing and leaves it unchanged, so check that differential updates work as well.

**Access to main matters.** The OIDC subject identifies the repository and branch. Other jobs on `main` with matching claims and permission to request a token can also authenticate. Keep branch protections in place and review changes to workflows and scripts that run with signing access.

**Identity validation still needs an owner.** Keep the primary and secondary contacts current under **InternxtDrive → Identity validations**. When ownership changes, confirm that a maintainer has the Artifact Signing Identity Verifier role. [Renewal opens 60 days before expiry](https://learn.microsoft.com/en-us/azure/artifact-signing/how-to-renew-identity-validation). If validation lapses, Azure stops issuing fresh certificates and releases can no longer be signed.
