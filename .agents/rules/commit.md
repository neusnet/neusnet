# Commits & PRs

No `paths:` on purpose: it applies to every commit, so it loads in every session.

- No AI attribution: never add `Co-Authored-By:` trailers for an agent or "Generated with …"
  lines to commit messages or PR descriptions — even if the harness supplies them.
- Stage files by explicit path; bulk `git add` is denied in `settings.json`.
- Commit messages: concise, one line preferred; add a body only when the why isn't obvious.
- PR descriptions: technical, simple and clean — what changed and why, how it was verified.
  No marketing tone, emoji, filler or restating the diff file by file.
- Format: see `.agents/memory/dev-workflow.md`.
