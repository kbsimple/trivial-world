# Trivial World

**Play Now: [trivial-world.netlify.app →](https://trivial-world.netlify.app)**

A web/PWA trivia game for in-person social play, with a web-based question generator for creating custom question packs.

---

## What the Game Is

### Overview

Trivial World enables in-person social trivia gameplay where one person acts as the **game conductor**, reading questions aloud from the app while participants play together. The app handles category selection, question management, and scoring — players engage in a shared physical space around the mobile device.

### Features

- **Game Conductor Model**: One person reads questions, everyone plays together
- **6 Trivia Categories**: Adapted from Trivial Pursuit for modern interests
- **Custom Question Packs**: Generate packs with a coding agent using the [pack publishing skill](.agents/skills/trivial-world-pack-publishing/SKILL.md) — no Ollama needed
- **Per-Player Packs**: Play from a shared pack, or let each player pick their own pack or combo
- **Offline-First PWA**: No network required for core gameplay after first load
- **Growing Pack Library**: 20+ packs available at [trivial-world.netlify.app](https://trivial-world.netlify.app)

### How to Play

#### Starting a Game

1. **Open the app** on your mobile device
2. **Select a question pack** from the pack selection screen
   - 20+ packs are available — the Starter Pack is included by default
   - Add more packs at any time with the [pack publishing skill](.agents/skills/trivial-world-pack-publishing/SKILL.md)
   - Choose **Shared** (all players use the same pack) or **Custom** (each player picks their own pack or combo)
3. **Add participants** — Enter names for each player (1–6 players)
4. **Tap "Start Game"** to begin

#### Game Flow

The game follows a turn-based structure:

1. **Choose a category**
2. **Answer a question**
3. **If correct, continue. If incorrect, move to the next player.**
4. **Once all categories are covered, answer the final question in a category chosen by the opponents.**
5. **If this question is answered, the game is over.**

#### Categories

| Color | Category | Topics |
|-------|----------|--------|
| 🔵 Blue | The World Outside | Game maps, landmarks, anime settings |
| 🩷 Pink | Pop Culture & Streaming | Streamers, memes, Marvel, YouTubers |
| 🟡 Yellow | Milestones & Myths | Tech history, ancient warriors, battles |
| 🟣 Purple | Animation and Artwork | Comics, graphic novels, artists |
| 🟢 Green | Tech, Space & Logic | AI, astronomy, apex predators |
| 🟠 Orange | Sports & Gaming | Pro sports, college sports, esports |

#### Winning

Complete all of your pack's categories to enter the Championship Round, then answer one championship question correctly to win. Progress is shown as colored category dots — there is no board or wedge collection.

---

## Installation & Engineering

### Prerequisites

- **Node.js** 18+
- **pnpm** 9.0+ (`npm install -g pnpm`)
- **Expo CLI** (installed automatically)
- **Coding agent** (optional, for generating question packs via the [pack publishing skill](.agents/skills/trivial-world-pack-publishing/SKILL.md))
- **Ollama** (optional, for the standalone generator web app only)

### Installation

```bash
# Clone the repository
git clone <repo-url>
cd trivial-world

# Install dependencies
pnpm install
```

### Running the Apps

#### Mobile App (Web/PWA)

```bash
# Navigate to mobile app
cd apps/mobile

# Start Expo web dev server
pnpm start
```

The app runs at http://localhost:8081 (Expo web). Production build: `pnpm build:web`.

#### Deploying to Netlify

The mobile app is a static PWA. The included `apps/mobile/netlify.toml` configures the build for you.

1. Push this project to a GitHub/GitLab/Bitbucket repo.
2. In Netlify, **Add a new site → Import an existing project** and pick your repo.
3. Set **Base directory** to `apps/mobile` (the rest fills in from `netlify.toml`).
4. Click **Deploy site**. You get a `https://<random-name>.netlify.app` URL, and every push to your default branch redeploys automatically.

### Creating Custom Question Packs

The fastest way to add a pack is with the [Trivial World pack publishing skill](.agents/skills/trivial-world-pack-publishing/SKILL.md) — no external tools or Ollama required.

#### Using the pack publishing skill (recommended)

Ask a coding agent at the repo root to create a pack using `.agents/skills/trivial-world-pack-publishing/SKILL.md`, and include the topic. This is the canonical workflow. The agent then:

1. Generates the questions (and presents them for your review if you ask)
2. Builds the pack JSON with a proper UUID, checksum, and metadata
3. Installs it to `apps/mobile/public/packs/`
4. Updates the pack index at `apps/mobile/public/api/v1/packs.json`
5. Builds and runs tests
6. Commits and pushes — Netlify redeploys the game site

**To install a pre-made pack JSON file:** ask the agent to use the same skill to install `path/to/mypack.json`. The skill validates the file and runs the install/deploy steps.

#### Generator web app (offline/batch alternative)

A standalone Next.js generator app lives at `apps/generator`. It uses Ollama for AI generation and is useful for batch workflows outside of agent sessions.

```bash
# Requires Ollama running locally
ollama serve
ollama pull llama3.2

cd apps/generator && pnpm dev
# Open http://localhost:3000
```

### Project Structure

```
trivial-world/
├── apps/
│   ├── mobile/           # Expo web/PWA app (web-only — native build path removed in v12.0)
│   │   ├── app/          # Screens (Expo Router)
│   │   ├── components/   # Reusable UI components
│   │   ├── stores/       # Zustand state management
│   │   └── constants/    # Theme, categories, colors
│   │
│   └── generator/        # Next.js web app for AI question generation
│       ├── app/          # Pages (App Router)
│       ├── components/   # UI components
│       ├── hooks/        # React hooks
│       └── lib/          # Ollama client, storage, export
│
├── packages/
│   └── types/            # Shared TypeScript types & Zod schemas
│
└── .planning/            # Project documentation & phase plans
```

### Development Commands

```bash
# Root level (monorepo)
pnpm build      # Build all packages
pnpm test       # Run all tests
pnpm lint       # Lint all packages
pnpm typecheck  # TypeScript check all packages

# Mobile app only
cd apps/mobile
pnpm start      # Start Expo dev server
pnpm test        # Run mobile tests

# Generator app only
cd apps/generator
pnpm dev          # Start Next.js dev server
pnpm build        # Build for production
pnpm test         # Run generator tests
```

---

## Tech Stack & Implementation Notes

### Tech Stack

- **Mobile (Web/PWA)**: Expo SDK 56, React Native 0.85 (web export), React 19
- **Web**: Next.js 16, React 19, Tailwind CSS
- **State**: Zustand 5 with persist middleware
- **Storage**: IndexedDB (idb-keyval) + sessionStorage (offline-first web)
- **UI**: Tamagui 2.x (mobile), Tailwind (web)
- **Animations**: react-native-reanimated 3.x
- **AI**: Ollama with Vercel AI SDK
- **Validation**: Zod 4 schemas
- **Monorepo**: Turborepo 2, pnpm workspaces

### Question Pack Format

Pack files follow this structure:

```json
{
  "metadata": {
    "id": "<RFC-4122 UUID>",
    "name": "My Custom Pack",
    "description": "One-sentence description.",
    "version": "1.0.0",
    "author": "Author Name",
    "createdAt": "2026-01-01T00:00:00.000Z",
    "updatedAt": "2026-01-01T00:00:00.000Z",
    "categoryCounts": { "blue": 10, "pink": 10, "yellow": 10, "purple": 10, "green": 10, "orange": 10 },
    "totalQuestions": 60,
    "checksum": "<sha256 of serialized questions array>",
    "schemaVersion": "1.0.0",
    "contentEncoding": "identity",
    "size": 0
  },
  "questions": [
    {
      "id": "blue-001",
      "category": "blue",
      "questionText": "What is the capital of France?",
      "answerText": "Paris",
      "difficulty": "easy"
    }
  ]
}
```

Valid `difficulty` values: `"easy"`, `"medium"`, `"hard"`.

## License

MIT