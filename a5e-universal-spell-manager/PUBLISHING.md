# Maintainer: publish the first experimental release

This package contains the source repository, not a ready-hosted release. No personalized links have been invented. The included release workflow fills in all URLs based on the real GitHub repository name.

## 1. Create the GitHub repository

- Suggested repository name: `a5e-universal-spell-manager`.
- Suggested description: **Spell discovery, spellbook management, preparation, and loadouts for Level Up: Advanced 5E in Foundry VTT. Experimental.**
- Choose a **public** repository; leave "Add a README", preset license and .gitignore unchecked since this package already includes them.
- Enable Issues in repository settings if needed.
- Extract the source package to a folder. Upload **the contents inside** the `a5e-universal-spell-manager` folder into the repository root, so `module.json`, `register.js`, `README.md`, `LICENSE`, and `.github/` are at the root, not inside a second folder.
- Keep hidden/dot-prefixed files and directories, especially `.github/workflows/`, `.github/ISSUE_TEMPLATE/`, and `.gitignore`. If browser upload omits them, add them individually or use GitHub Desktop or Git. On GitHub, verify that both workflows appear in the Actions tab.
- Add your screenshots per [screenshots/README.md](screenshots/README.md). Optional before first release.
- The copyright notice and manifest author currently use a neutral project-contributor name. Change them to your preferred public name/handle if you wish. Forks/redistributions must retain the original MIT notice after publication; do not remove third-party rights.

## 2. Generate the release

1. In your new repository, open **Actions → Prepare Foundry release → Run workflow** on the default branch. If Actions are disabled, enable them in Settings first.
2. Wait for the tests and packaging to finish. The workflow validates the source version, creates `module.json` and `module.zip`, and creates an **unpublished draft release** tagged `v0.1.0` (or the current manifest version).
3. Open **Releases**, edit the draft, and review the notes and two generated assets. Do not substitute GitHub's automatic source-code ZIP for `module.zip`.
4. Leave the GitHub *pre-release* box unchecked and set it as the latest release, then **Publish release** when you are ready. The release title and documentation explicitly identify v0.1.0 as experimental. This choice allows Foundry to use GitHub's stable latest-release manifest URL, which ignores releases flagged as pre-release. If you deliberately mark it as a pre-release instead, users need a version-specific manifest URL and should not rely on automatic latest-release updates.

The workflow does not publish on its own. There are no external credentials to configure: it uses GitHub's built-in token with permissions limited to repository contents. The separate validation workflow uses read-only permissions.

If the release workflow fails because it cannot create a draft, check that Actions and workflow permissions permit release creation. Check for an existing release with the same version. Do not overwrite an already-published version; fix the source, bump the version, and prepare a new release.

## 3. Verify the live public installation

Once published, the release notes contain the exact installation URL. It follows this pattern:

```text
https://github.com/YOUR-USERNAME/YOUR-REPOSITORY/releases/latest/download/module.json
```

- Open the manifest URL while signed out or in a private browser window. It should return the released JSON, not a GitHub HTML page or a login prompt.
- Follow its `download` URL; it should return the matching module ZIP.
- In a separate test world or backed up Foundry install, install through the manifest URL, enable the module, and verify the main UI opens.
- Record the exact Foundry V14 build and A5E system version in the README compatibility table.
- With a fresh/duplicated caster: acquire a spell, prepare it, check casting on the native sheet, then archive and restore it. Try a known caster and loadout.
- Share the repository and the stable manifest URL, not just the source-code ZIP.

## 4. Future releases

1. Make and test changes.
2. Increase `version` in the root `module.json` (e.g., `0.1.1`).
3. Add the relevant release entry to `CHANGELOG.md`.
4. Run the release workflow again and review/publish its new draft as latest.
5. Foundry users installed from the stable manifest URL can check for module updates normally.

The module's runtime ID remains `a5e-universal-spell-manager`. Do not change it for ordinary updates; existing actor data and archive flags rely on it.

## Manual fallback

With Python 3 and Node.js installed, from the repository root:

```sh
node --test tests/manager.test.mjs
python tools/build_release.py --repository YOUR-USERNAME/YOUR-REPOSITORY
```

This generates `dist/module.json`, `dist/module.zip`, and `dist/release-notes.md`. Replace YOUR-USERNAME/YOUR-REPOSITORY with the real account and repository. Create a GitHub release draft tagged `v0.1.0` (matching version in the manifest), paste the release notes, attach the two distribution assets, and publish it as latest when satisfied. Do not upload the entire `dist` folder into the source repository.

## Later: official Foundry package listing

Once the manifest URL works and there has been more playtesting, consider requesting a package listing through Foundry's community package submission process. The README, license, release assets and stable manifest already provide the foundation. See [Foundry's module development documentation](https://foundryvtt.com/article/module-development/).

## Optional public announcement

> A5E Universal Spell Manager is a free, open-source experimental Foundry VTT 14 module for Level Up: Advanced 5E. It lets players discover eligible spells from installed compendia, manage preparation and spellbook counts, archive manager-added spells, and save preparation loadouts. It supports known, prepared, learned-and-prepared, and custom casting modes. No content packs or other add-on modules are required. This is an early playtest release; feedback across all classes and system versions is welcome.
>
> Repository: [insert public repository URL]
> Foundry manifest: [insert stable manifest URL]
