---
name: "Trivial World Pack Publishing"
description: "Use this when creating, validating, testing, or publishing trivia packs for Trivial World."
---
# Trivial World Pack Publishing

Use this workflow when creating, editing, validating, or publishing trivia packs for a Trivial World repository.

## 1. Sync & Inspect
1. Check `git status` and pull the latest `main` (`git pull --ff-only`).
2. Read `apps/mobile/public/api/v1/packs.json` and one or two existing pack files in `apps/mobile/public/packs/` to confirm the current schema, naming style, and category conventions.

## 2. Author Questions
1. Structure each pack across the 6 fixed color categories: `blue`, `pink`, `yellow`, `purple`, `green`, `orange`.
2. Default to 60 questions per pack (10 per color: 3 `easy`, 5 `medium`, 2 `hard`) unless the user specifies another count (minimum 20 questions per pack).
3. Include concise, engaging `tidbits` on every question. Add `source` URLs when questions are drawn from specific quotes, articles, or posts.
4. Fact-check dates, stats, and quotes via web search or primary sources. For math or logic brain teasers, programmatically verify every answer in Python before writing the pack file.
5. Keep political or media-criticism topics balanced, concrete, and source-attributed.

## 3. Generate & Validate Pack Files
1. Save each pack at `apps/mobile/public/packs/{slug}-{first-8-hex-of-uuid}.json`.
2. Compute `metadata.checksum` as the SHA-256 hex digest of the compact ASCII-escaped `questions` JSON array:
   `hashlib.sha256(json.dumps(questions, separators=(",", ":"), ensure_ascii=True).encode("utf-8")).hexdigest()`
3. Set `metadata.size` to the exact byte length of the written JSON file (re-serialize once after computing the exact byte length so `metadata.size` matches `os.path.getsize` to the byte).
4. Add or update the pack entry in `apps/mobile/public/api/v1/packs.json` with matching `id`, `name`, `description`, `version`, `totalQuestions`, `categoryCounts`, `size`, `checksum`, and `downloadUrl`.
5. Run a validation check confirming unique UUIDs and question IDs, exact category and difficulty counts, valid JSON, and matching checksums and byte sizes.

## 4. Build, Test & Deploy
1. Run the workspace build: `COREPACK_HOME=/workspace/.corepack pnpm build`.
2. Check `git status`; if `apps/mobile/.tamagui/tamagui.config.json` became dirty from the build, revert it (`git checkout -- apps/mobile/.tamagui/tamagui.config.json`).
3. Run the mobile test suite: `cd apps/mobile && COREPACK_HOME=/workspace/.corepack pnpm test run` and confirm all tests pass.
4. Stage only the intended pack JSON files and `apps/mobile/public/api/v1/packs.json`, commit cleanly to `main` (without model or provider `Co-Authored-By` trailers), and push to `origin main`.
5. Verify the live Netlify catalog at `https://trivial-world.netlify.app/api/v1/packs.json` returns HTTP 200 with the updated pack count and new pack files.
