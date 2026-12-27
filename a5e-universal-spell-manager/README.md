# A5E Universal Spell Manager

A free, open-source quality-of-life module for **Level Up: Advanced 5th Edition (A5E)** in Foundry Virtual Tabletop.

Build a spellbook, discover eligible spells, manage preparation, and save spell loadouts without searching through individual compendium entries or manually dragging every spell onto a character sheet.

**Status: experimental v0.1.0.** Designed for Foundry VTT 14 and the A5E game system (`a5e`). Initial live-world playtesting was successful, but broad compatibility testing across A5E versions, classes, archetypes, and other modules is still needed. Back up your world and try it on a duplicated character first.

<!-- SCREENSHOTS: Once your screenshots are in the screenshots/ folder, remove
     these comment markers and use the following Markdown.

## Screenshots

![Spell Manager showing class, spellbook, counters, and filtered spell catalogue](screenshots/spell-manager.png)

![A character's existing spellbook with preparation and archive controls](screenshots/spellbook.png)

![Saved preparation loadouts](screenshots/loadouts.png)

-->

## Features

- **Spell discovery:** Filter installed spell compendia by class, spell level, school, source and name. Preview a spell on its normal item sheet.
- **Spell acquisition:** Select several spells for import to your chosen A5E spellbook, keeping their native actions, effects, and casting configuration.
- **Casting modes:** Supports known-spell, prepared-spell, learned-and-prepared, and manual management.
- **Live counters:** Project cantrip, known spell, preparation and always-prepared totals before applying selections.
- **Preparation:** Explicitly prepare or unprepare ordinary existing spells.
- **Loadouts:** Save and reapply a collection of prepared spells, such as combat, exploration, or downtime.
- **Archives:** Archive manager-added spells and later restore their customized item data. Previously existing spells cannot be archived through this module.
- **Flexibility:** Optional limit enforcement, user-defined limits, rare/off-list spell access switches, and bonus spell exemptions.
- **Independent:** Uses spell documents already installed in your Foundry instance. No required add-on modules, bundled spell compendia, or changes to A5E's system files.

## Compatibility

| Requirement | Status |
| --- | --- |
| Foundry VTT | Version 14 targeted and initially playtested |
| Game system | [Level Up: Advanced 5E (A5E)](https://github.com/Pjb518/FoundryVTT-Level-Up-Official) |
| A5E system versions | Exact tested version not yet documented; please include yours in issue reports |
| Other Foundry versions | Not verified |
| Additional modules | None required |
| Interface | English |

Class-specific defaults currently cover Wizard, Cleric, Druid, Herald, Bard, Sorcerer, and Warlock. Additional and homebrew classes can use available system casting metadata or manually configured limits and mode. This is not a claim that every class or special feature has automatic rules coverage.

## Installation

### Through Foundry's module installer

1. Open this repository's **Releases** page.
2. Open the current published experimental release. Copy the direct download link for its `module.json` asset, or use the stable manifest URL in the release notes.
3. In Foundry Setup, choose **Add-on Modules → Install Module** and paste that manifest URL.
4. Open your A5E world and enable **A5E Universal Spell Manager** under Manage Modules.

The stable manifest URL is included in each release's notes and supports Foundry's normal update mechanism. If installing a specific release, check its version before continuing. Published packages are experimental even if GitHub labels them "Latest".

### Manual installation

1. Download the `module.zip` asset from the desired release (not the auto-generated source-code archive).
2. Close Foundry and extract it into your Foundry User Data `Data/modules` folder.
3. Check that the manifest is at `Data/modules/a5e-universal-spell-manager/module.json`.
4. Restart Foundry and enable the module in your world.

## Usage

1. Create or open an owned character with a class and an existing A5E spellbook. If necessary, create a spellbook on the normal Spells tab first.
2. Open the sheet's header menu and select **Spell Manager**.
3. Choose the class and spellbook you want to manage. Confirm the casting mode and review calculated limits. Limits are advisory unless you choose to enforce them.
4. Filter the available catalogue and select spells to add. Click spell names to open their normal sheets. Select preparation as appropriate.
5. Choose **Apply changes** to commit the selections. To manage already-owned spells, select **My spellbook** in the view filter.

Use **Class & book** to change context. The same module works independently with each actor and world. Pending selections are discarded if you close, switch context or refresh without applying. Selections hidden by filters are still applied.

If a custom sheet does not expose the header option, a Script macro can open the manager directly for the selected token or your assigned character:

```js
const actor = canvas.tokens.controlled[0]?.actor ?? game.user.character;
await game.modules.get("a5e-universal-spell-manager").api.openManager(actor);
```

### Casting modes

| Mode | Intended workflow |
| --- | --- |
| Learned + prepared | Wizards add learned spells to their book, then choose preparation. |
| Prepared from class list | Prepared casters review accessible spells and select preparation. |
| Known | Known-spell casters select a limited list; new acquisitions are marked always prepared. |
| Manual | Nonstandard or homebrew spellcasting can use explicit overrides. |

### Preparation and loadouts

Ordinary spell preparation can be changed explicitly in the manager. Always-prepared spells and recognized third-party managed spells are protected. Existing known-caster preparation states are not changed automatically.

Save a loadout from your currently prepared spells, then recall it when appropriate for your table's rules. Loadouts reapply preparation to spells already in that book; they do not create spells that are missing, expend resources, or enforce rest timing.

### Archives and customization

Spell copies created by this module can be archived. The manager stores their item data on the actor before removing them. This preserves item customizations for later restoration; preparation follows the new selection. Pre-existing copies stay in place unless modified explicitly through permitted preparation or counter-exemption controls.

The default catalogue searches installed Item compendia with spell-related names and editable world spell items. Choose **Search all Item compendia** in Class & book to include other packs. Refresh sources after changing compendium data.

## Important limitations

- Limits are estimates using available class formulas/resources and core A5E fallbacks. Bonus spells, subclass spell lists, rare spell rules, and other special benefits can require manual overrides. An off-list or rare-spell switch is not automatic rules permission.
- Multiclass management is per class and spellbook, not a fully automated combined casting progression. Use separate books where appropriate; counters reflect the selected book's contents.
- The module does not handle spell costs, spell slots, casting, automatic level-up acquisition, or automatically populate an entire prepared caster's list. Native A5E handles spell use.
- Not every third-party grant manager is recognized. Avoid using multiple managers to control the same spell entries.
- A batch failure may leave spells that were successfully added earlier in that batch. Existing spells are not automatically deleted; inspect the result and retry remaining additions.
- Archive data and loadouts persist as actor flags. Disabling the module leaves imported spell copies on the character, but makes the manager's UI unavailable until re-enabled. Back up your actors and their flags.

## Feedback and contributing

Report bugs or suggest improvements through this repository's **Issues** tab. Include Foundry and A5E versions, class and level, casting mode, steps to reproduce, expected/actual results, and relevant console errors. Please redact character names, server details, credentials, and any private or licensed content.

See [CONTRIBUTING.md](CONTRIBUTING.md) for developer tests and release instructions. A public experimental release is intended to help discover edge cases, not imply comprehensive rule validation.

## License and credits

Released under the [MIT License](LICENSE). Anyone may use, modify, fork, redistribute, or include the software in another project, including commercial projects, provided the required copyright and license notices are retained.

This is an independent, unofficial community module. It is not affiliated with or endorsed by Foundry Virtual Tabletop, EN Publishing, or the A5E system maintainers. It includes no commercial rulebook text, spell descriptions, artwork, or compendium database. It works with the content already legitimately installed in the user's world. The license applies to this module's code and documentation, not third-party content.

Thanks to the A5E system developers and community for their work on the game system and to the initial playtesters for their feedback.
