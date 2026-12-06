---
name: tema
description: Designs a new Kantor theme (the place the agents work in, such as a courier warehouse, a military HQ, a factory or a kitchen) from a description and saves it. Use when the user wants a new office theme, look or setting for Kantor.
argument-hint: "[tempat yang diinginkan]"
---

Design a Kantor theme for: $ARGUMENTS

1. Read `${CLAUDE_PLUGIN_ROOT}/prompts/theme.md` and `${CLAUDE_PLUGIN_ROOT}/docs/THEMES.md`. Open `${CLAUDE_PLUGIN_ROOT}/themes/kurir/theme.json` as a complete example of a theme that uses custom props.
2. If the description is a single word, decide the rooms yourself from what that place really has, and tell the user your choices in one line.
3. Write the theme JSON to a temporary file, for example `kantor-theme.json` in the system temp folder.
4. Check it:

   ```
   node "${CLAUDE_PLUGIN_ROOT}/scripts/check-theme.mjs" <file>
   ```

   Fix every error it prints and run it again until it reports `OK`. Warnings mean it repaired something; read them and fix the cause where it matters.
5. Save it with `--save`:

   ```
   node "${CLAUDE_PLUGIN_ROOT}/scripts/check-theme.mjs" <file> --save
   ```

   It prints the theme's id. Tell the user to pick the theme from the Tema tab in the office (it is stored in `~/.kantor/themes/<id>/`).
