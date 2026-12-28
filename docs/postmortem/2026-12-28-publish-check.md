# README validation for Burn

The default README checker stopped before checking the document. It searched
for metadata under the old skill name. The installed gh-publish package holds
the contract, SKILL.md and agents/openai.yaml. The lookup for “readme skill
metadata missing gh-publish” returned ext-missing-readme-gate-fallback.
Use the checker's documented README_SKILL_DIR override and verify the result.

The earlier workaround concerned a missing wrapper. Here the wrapper exists,
so setting README_SKILL_DIR to the installed gh-publish directory was enough.
The checker returned pass_no_change with exit 0. All local links resolved.
The default lookup remains outside this repository.
