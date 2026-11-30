# Contributing

Thanks for taking a look. This project is a reference implementation, so the
goal is _clarity over cleverness_: small, readable pieces that show how the
memory engines and the console connect.

## Philosophy

- Keep the wiring legible. Someone should be able to read one engine file and one
  panel and understand the flow.
- Improve the reference, don't silently production-harden it. Security and
  deployment work is explicitly out of scope (see the README's
  [Scope](README.md#scope); if you want to add it, call that out clearly in
  the PR.
- Prefer consistency across the three engines. If you change one API shape, change
  all three.

## Getting started

```bash
# Backend
npm install
cp .env.example .env            # fill in DEEPSEEK_API_KEY (and PINECONE_API_KEY)
docker run -d --name agent-memory-redis -p 6379:6379 redis:7
ollama pull nomic-embed-text
npm run dev                     # short :3000, long :3001, vector :3002

# Frontend
cd frontend
npm install
npm run dev                     # http://localhost:4000
```

## Before you open a pull request

Run the checks relevant to what you touched:

```bash
# Backend
npm run typecheck

# Frontend
cd frontend
npx eslint app components lib
npm run build
```

Then do a quick manual pass:

- chat on each engine you changed, then reload the history
- the long-term engines still scope by `x-user-id` (switch users, confirm isolation)
- save a fact, see it in the memories panel, delete it
- clear a thread and confirm it's gone
- check the console's loading, error, empty, and reset states
- resize to mobile and desktop widths (desktop should not scroll the page itself)

## Code guidelines

### TypeScript

- Keep `strict` happy. Avoid `any`; narrow `unknown` at the edges.
- Match the surrounding style (naming, error handling, comment density).

### Backends

- Keep the response shapes consistent across engines (`{ threadId, reply }`,
  `{ threadId, messages }`, `[{ id, text }]`, `{ error }`).
- Never log secrets or full user payloads. Errors returned to the client should be
  short and generic.
- Preserve user scoping: pass `x-user-id` through the namespaced store and the
  per-user thread key. Never let tool calls read another user's namespace.
- Tool failures should be caught and returned to the model as a short message, not
  crash the request.

### Frontend

- Use Tailwind utilities and the existing design tokens (engine gradients, panel
  surfaces, `scrollbar-thin`); don't introduce a second styling system.
- Keep the backend calls on the `/api/*` proxy in `lib/api.ts` — don't fetch the
  engines cross-origin.
- Accessibility matters: label inputs, keep focus states, use `aria-*` on icon-only
  buttons, and preserve keyboard send (`Enter` / `Shift+Enter`).
- Verify responsive behavior at the `lg`/`xl` breakpoints; the desktop shell should
  stay viewport-height with panels scrolling internally.

### Dependencies

Add a dependency only when it earns its place. Explain the tradeoff in the PR.

## Commit messages

- Use a short imperative subject, e.g. `Add memory delete to the console`.
- Explain _why_ in the body if the change isn't obvious.
- Reference an issue when one exists.

## Pull requests

- Keep PRs small and focused; split unrelated changes.
- Describe behavior changes and any impact on the API or on the security posture.
- Include before/after screenshots for UI changes.
- Do not commit `.env`, API keys, or generated build output.

## Reporting issues

Include what you ran, what you expected, and what happened (with the relevant
server log lines). Redact keys and personal data.

If you find a security issue, don't open a public issue with exploit details —
contact the maintainer privately and give them a chance to respond first.

## License

By contributing, you agree that your contributions are licensed under the
[MIT License](LICENSE).
