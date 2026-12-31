---
name: "Trivial World Pack Publishing"
description: "Use this when creating, validating, testing, or publishing trivia packs for Trivial World."
---
# Trivial World Pack Publishing

Use this workflow when creating, editing, validating, or publishing trivia packs for a Trivial World repository. This is the canonical skill for the pack workflow (formerly also documented as `tw-add-pack`). Run commands from the repository root unless stated otherwise.

Packs can be written directly in the agent session without Ollama or the generator web app. The standalone generator in `apps/generator/` remains available for offline or batch generation with Ollama.

## 1. Sync & Inspect
1. Check `git status` and pull the latest `main` (`git pull --ff-only`).
2. Read `apps/mobile/public/api/v1/packs.json` and one or two existing pack files in `apps/mobile/public/packs/` to confirm the current schema, naming style, and category conventions. The authoritative schemas are in `packages/types/src/question-pack.ts` and `packages/types/src/category.ts`.
3. If the user provides a pre-made pack JSON file, skip to section 3 and follow the pre-made pack instructions.

## 2. Author Questions
1. Identify the topic, pack name, and author to credit, asking together in a single message for any that the user has not provided and that cannot be inferred from the request or existing packs.
2. Structure each pack across the 6 fixed color categories:
   - `blue`: The World Outside (game maps, landmarks, anime settings)
   - `pink`: Pop Culture & Streaming (streamers, memes, Marvel, YouTubers)
   - `yellow`: Milestones & Myths (tech history, ancient warriors, battles)
   - `purple`: Animation and Artwork (comics, graphic novels, artists)
   - `green`: Tech, Space & Logic (AI, astronomy, apex predators)
   - `orange`: Sports & Gaming (pro sports, college sports, esports)
3. Default to 60 questions per pack (10 per color: 3 `easy`, 5 `medium`, 2 `hard`) unless the user specifies another count (minimum 20 questions per pack). For other counts, aim for roughly 30% easy, 50% medium, and 20% hard.
4. Give each question a unique `id` within the pack, usually `<category>-<zero-padded-3-digit-number>` (for example, `blue-001`), plus `category`, `difficulty`, `questionText`, and `answerText`. Question IDs may contain only lowercase letters, numbers, and hyphens. `questionText` must be 10–500 characters and `answerText` 1–200 characters.
5. Write clear questions with one unambiguous answer, keep answers concise, and avoid duplicate questions. Tie questions in every category to the pack's topic.
6. Include concise, engaging `tidbits` on every question (a string of at most 500 characters). Add `source` URLs when questions are drawn from specific quotes, articles, or posts.
7. Fact-check dates, stats, and quotes via web search or primary sources. For math or logic brain teasers, programmatically verify every answer in Python before writing the pack file.
8. Keep political or media-criticism topics balanced, concrete, and source-attributed.
9. If the user wants to review the questions before publishing, present them grouped by category with each question's ID, difficulty, text, and answer. Apply corrections, show the affected questions again, and wait for approval before continuing.

## 3. Generate & Validate Pack Files
1. For a new pack, generate an RFC 4122 UUID, for example with `python3 -c "import uuid; print(uuid.uuid4())"`. Save each pack at `apps/mobile/public/packs/{slug}-{first-8-hex-of-uuid}.json`. Make the slug by lowercasing the name, replacing spaces with hyphens, and removing punctuation other than hyphens. Example: `90s Gaming Nostalgia` with ID `a1b2c3d4-...` becomes `90s-gaming-nostalgia-a1b2c3d4.json`.
2. Before overwriting an existing pack file, check its version. If the incoming version is the same, ask the user whether to overwrite. If the incoming version is newer, proceed and update the existing file and index entry. Do not replace a pack with an older version without asking the user.
3. For a new pack, assemble this structure, using version `1.0.0` and ISO 8601 UTC timestamps:

```json
{
  "metadata": {
    "id": "<uuid>",
    "name": "<pack name>",
    "description": "<one-sentence description>",
    "version": "1.0.0",
    "author": "<author>",
    "createdAt": "<ISO timestamp>",
    "updatedAt": "<ISO timestamp>",
    "categoryCounts": { "blue": 10, "pink": 10, "yellow": 10, "purple": 10, "green": 10, "orange": 10 },
    "totalQuestions": 60,
    "checksum": "<sha256>",
    "schemaVersion": "1.0.0",
    "contentEncoding": "identity",
    "size": 0
  },
  "questions": [
    {
      "id": "blue-001",
      "category": "blue",
      "difficulty": "easy",
      "questionText": "...",
      "answerText": "...",
      "tidbits": "..."
    }
  ]
}
```

4. Compute `metadata.checksum` as the SHA-256 hex digest of the compact ASCII-escaped `questions` JSON array:
   `hashlib.sha256(json.dumps(questions, separators=(",", ":"), ensure_ascii=True).encode("utf-8")).hexdigest()`
5. Set `metadata.size` to the exact byte length of the written JSON file (re-serialize once after computing the exact byte length so `metadata.size` matches `os.path.getsize` to the byte).
6. Add or update the pack entry in the `packs` array of `apps/mobile/public/api/v1/packs.json`. Replace the entry with the same `id`, otherwise append a new one. The game loads this index, and every installed pack must appear in it. Copy the matching fields from the pack and set `downloadUrl` to `https://trivial-world.netlify.app/packs/<filename>`:

```json
{
  "id": "<metadata.id>",
  "name": "<metadata.name>",
  "description": "<metadata.description>",
  "author": "<metadata.author>",
  "version": "<metadata.version>",
  "totalQuestions": 60,
  "categoryCounts": { "blue": 10, "pink": 10, "yellow": 10, "purple": 10, "green": 10, "orange": 10 },
  "downloadUrl": "https://trivial-world.netlify.app/packs/<filename>",
  "checksum": "<metadata.checksum>",
  "size": 30300
}
```

   The numbers above are examples; copy the actual values from the pack's `metadata`.
7. Run a validation check confirming unique UUIDs and question IDs, exact category and difficulty counts, valid JSON, and matching checksums and byte sizes. Confirm that `totalQuestions` and each category count match the actual questions, and validate against `QuestionPackSchema` and `PackIndexEntrySchema`.

### Pre-made Packs
Validate the supplied file against `QuestionPackSchema`: at minimum, confirm a valid UUID in `metadata.id`, a non-empty `name` and `author`, a semantic version (such as `1.0.0`), a positive `totalQuestions`, a `categoryCounts` object, a checksum, and a `questions` array whose length matches `totalQuestions`. If required data is missing or invalid, tell the user what is wrong and stop.

Verify the supplied checksum using the calculation above. If it differs, stop and tell the user rather than silently changing the pack. Then install the validated pack, fix its size, and update the index as described above, preserving its existing ID.

## 4. Build, Test & Deploy
1. Run the workspace build: `COREPACK_HOME=/workspace/.corepack pnpm build`.
2. Check `git status`; if `apps/mobile/.tamagui/tamagui.config.json` became dirty from the build, revert it (`git checkout -- apps/mobile/.tamagui/tamagui.config.json`).
3. Run the mobile test suite: `cd apps/mobile && COREPACK_HOME=/workspace/.corepack pnpm test run` and confirm all tests pass. If the build or tests fail, show the error and stop; do not commit broken state.
4. Back in the repository root, stage only the intended pack JSON files and `apps/mobile/public/api/v1/packs.json`, commit cleanly to `main` (without model or provider `Co-Authored-By` trailers), and push to `origin main`. For a new pack, use a message such as:

```text
feat(packs): add "<pack name>" v<version>

<totalQuestions> questions across <N> categories.
```

5. Verify the live Netlify catalog at `https://trivial-world.netlify.app/api/v1/packs.json` returns HTTP 200 with the updated pack count and new pack files. Packs are served as static JSON from the game site; no server-side changes are needed.
6. Tell the user which pack file was installed, confirm that the pack index was updated, and share the game URL: `https://trivial-world.netlify.app`.
