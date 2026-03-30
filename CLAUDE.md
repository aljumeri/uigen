# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run setup        # First-time setup: install deps, generate Prisma client, run migrations
npm run dev          # Dev server with Turbopack at http://localhost:3000
npm run build        # Production build
npm run lint         # ESLint
npm test             # Run all Vitest tests
npm run db:reset     # Reset SQLite database (destructive)
```

To run a single test file: `npx vitest run src/lib/transform/__tests__/jsx-transformer.test.ts`

## Environment

`.env` requires:
- `ANTHROPIC_API_KEY` — optional; without it, `MockLanguageModel` in `src/lib/provider.ts` returns static component code instead of calling Claude
- `JWT_SECRET` — optional; defaults to `"development-secret-key"` in development

## Architecture

UIGen is an AI chat interface where users describe React components and Claude generates them live. The generated code runs in a sandboxed iframe preview — no files are written to disk.

### Core Data Flow

1. User sends a chat message → `POST /api/chat` (`src/app/api/chat/route.ts`)
2. Server calls `streamText` (Vercel AI SDK) with two tools: `str_replace_editor` and `file_manager`
3. Claude calls these tools to create/modify files in a `VirtualFileSystem` instance
4. The AI response streams back to the client
5. Client reconstructs the VirtualFileSystem and re-renders the preview iframe

### Virtual File System (`src/lib/file-system.ts`)

`VirtualFileSystem` is an in-memory tree of `FileNode` objects (files and directories). It serializes to/from plain JSON for transport over the API and storage in the database (`Project.data` column). The exported singleton `fileSystem` is only used server-side per-request; the client maintains its own instance via `FileSystemContext`.

### Preview Pipeline (`src/lib/transform/jsx-transformer.ts`)

- `transformJSX()` — Babel-transforms JSX/TSX to plain JS in the browser context
- `createImportMap()` — Builds a browser `<importmap>` from all VFS files, mapping paths to `blob:` URLs. Third-party imports (non-relative, non-`@/`) are proxied through `https://esm.sh/`
- `createPreviewHTML()` — Returns a full HTML document string that is loaded into the preview `<iframe>` via `srcdoc`. Tailwind CSS is loaded from CDN (`cdn.tailwindcss.com`)

The preview entry point is always `/App.jsx` (or `/App.tsx`).

### AI Tools (`src/lib/tools/`)

- `str_replace_editor` (`str-replace.ts`) — Text-editor–style tool: `view`, `create`, `str_replace`, `insert` commands that operate on the server-side VirtualFileSystem
- `file_manager` (`file-manager.ts`) — Higher-level operations: rename, delete, list

Both tools are built with factory functions that close over a specific `VirtualFileSystem` instance per request.

### Authentication

JWT-based with `jose`. Sessions are stored in an `httpOnly` cookie (`auth-token`, 7-day expiry). `src/lib/auth.ts` is marked `server-only`. The middleware (`src/middleware.ts`) protects `/api/projects` and `/api/filesystem`.

Anonymous users can use the app without signing in but their work is not persisted. Registered users get automatic project persistence — the full message history and VFS state are saved to `Project.messages` and `Project.data` (both JSON strings) after each AI response.

### Database

Prisma with SQLite (`prisma/dev.db`). Prisma client is generated to `src/generated/prisma` (not the default location). Schema has two models: `User` and `Project`. `Project.data` holds the serialized VirtualFileSystem; `Project.messages` holds the full Vercel AI SDK message array.

### Routing

- `/` — Home; redirects authenticated users to their most recent project, or shows anonymous landing
- `/[projectId]` — Project view with chat + preview panels; unauthenticated access redirects to `/`
- `/api/chat` — Streaming AI endpoint (`maxDuration = 120s`)

Next.js 15 dynamic route params are `Promise`-typed and must be awaited: `const { projectId } = await params`.

## Coding Guidelines

### Conventions

- **File naming**: PascalCase for components (`ChatInterface.tsx`), kebab-case for utilities (`jsx-transformer.ts`)
- **Imports**: Always use the `@/` alias for internal imports (configured in `tsconfig.json`)
- **Prisma client**: Import from `@/lib/prisma`, not directly from `@prisma/client`. The generated client lives in `src/generated/prisma` (non-default path set in `schema.prisma`)
- **Server-only code**: Mark files that must not be bundled client-side with `import "server-only"` (see `src/lib/auth.ts`)
- **State management**: Use React Context for shared state; local `useState` for UI-only state. No Redux/Zustand.

### VirtualFileSystem

- All paths must start with `/`. The class normalizes them internally, but be consistent.
- File operation methods return `null`/`false` on failure; string-returning methods (e.g. `replaceInFile`, `viewFile`) return strings starting with `"Error:"` on failure — always check for this prefix.
- `deserialize()` expects `Record<string, string>` (path → content); `deserializeFromNodes()` expects `Record<string, FileNode>`. Use the correct one: the API sends `FileNode` records, the anon tracker stores plain strings.

### Context Pattern

Both `FileSystemContext` and `ChatContext` follow the same pattern:
```
// contexts/foo-context.tsx
const FooContext = createContext<FooContextType | null>(null);
export function FooProvider({ children, ...props }) { ... }
export function useFoo() {
  const ctx = useContext(FooContext);
  if (!ctx) throw new Error("useFoo must be used within FooProvider");
  return ctx;
}
```
Hooks throw if called outside their provider — do not use them in server components.

### Refresh Trigger Pattern

`FileSystemContext` exposes `refreshTrigger: number` which increments on every mutation. Components that render file system contents should include `refreshTrigger` in their dependency arrays rather than subscribing to individual file state.

### Tool Call Flow (client-side)

AI tool calls arrive via the Vercel AI SDK's `onToolCall` callback in `ChatContext`. They are forwarded to `FileSystemContext.handleToolCall()`, which dispatches to the appropriate `VirtualFileSystem` method and increments `refreshTrigger`. When adding new tool support, wire it through this dispatch rather than calling VFS methods directly.

### Anonymous Work Persistence

`src/lib/anon-work-tracker.ts` stores work-in-progress in `sessionStorage` (cleared on tab close). It is called from `ChatContext` whenever messages or file system state change. On sign-in/sign-up, `clearAnonWork()` must be called to avoid stale data being restored.

### Preview Entry Point

`PreviewFrame` searches for the entry point in this order: `/App.jsx` → `/App.tsx` → `/index.jsx` → `/index.tsx` → first `.jsx`/`.tsx` file found. The generation system prompt instructs Claude to always create `/App.jsx` first, so new projects reliably have a known entry point.

### Third-Party Packages in Preview

The import map in `createImportMap()` automatically maps any non-relative, non-`@/` import to `https://esm.sh/<package>`. Generated components can use any npm package without extra configuration, but only packages available on esm.sh will work at runtime.

## Testing

Tests use **Vitest + React Testing Library** with a `jsdom` environment (configured in `vitest.config.mts`).

- Context hook tests use `renderHook` and wrap with the relevant Provider
- Use `act()` for all state-mutating calls
- To test tool call handling, capture the `onToolCall` callback passed to `useChat` and invoke it directly:
  ```ts
  let capturedOnToolCall: (tc: ToolCall) => void;
  vi.mocked(useChat).mockImplementation((config) => {
    capturedOnToolCall = config.onToolCall!;
    return mockReturn;
  });
  // ... render, then:
  capturedOnToolCall({ toolCall: { toolName: "str_replace_editor", ... } });
  ```
- `VirtualFileSystem` has 65+ unit tests in `src/lib/__tests__/file-system.test.ts` covering path normalization, nested operations, and serialize/deserialize round-trips — run these when modifying the VFS class.
