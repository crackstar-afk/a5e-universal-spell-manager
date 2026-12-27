# Contributing

Contributions and forks are welcome. The project uses the MIT License; keep the required notices when redistributing it.

## Development

The module uses plain JavaScript ES modules and CSS, with no npm dependencies or compilation step.

- Foundry VTT 14 with the A5E game system for live testing.
- Node.js 22+ for automated tests.
- Python 3 for release packaging.

From the repository root:

```sh
node --test tests/manager.test.mjs
python tools/build_release.py --repository YOUR-USERNAME/YOUR-REPOSITORY
```

The builder writes distribution files under `dist/` and does not change the source manifest. Never commit a live world export, compendium data, commercial book text, credentials, or personal information.

## Live test matrix

Test on disposable duplicate actors. Record the exact Foundry build and A5E system version in each bug report.

- Fresh Wizard: correct class/book, learned spells, prepare and unprepare.
- Fresh Druid and Cleric: class-list eligibility, counts, preparation.
- Bard, Sorcerer, and Warlock: known/cantrip limits, availability, native casting.
- Herald: baseline progression and preparation.
- Existing customized character: opening/closing changes nothing; explicit preparation only.
- More than one spellbook and multiclass: correct context, no cross-book modifications.
- Rare spells, bonus exemptions, homebrew, and custom compendia.
- Archive and restore a manager-added spell with edited item data.
- Save and recall a loadout; missing spells are reported but not recreated.
- Batch rejection, invalid source, duplicate spell, and missing/invalid spellbook.
- With and without other modules, including third-party spell grant management.
- Player ownership restrictions and the GM's module management permissions.

## Release process

See [PUBLISHING.md](PUBLISHING.md). Keep the existing module ID stable for upgrades to installed copies. If releasing an independent fork that must coexist with the original, choose a different module ID and update code namespaces and paths as needed.

Any behavioral changes must be tested in Foundry as well as in the mocked tests where applicable. A passing automated test run is not equivalent to live-system compatibility.
