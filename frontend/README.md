# Agent Memory Console

A polished, responsive frontend for the `agent-memory` backends. Chat with an
agent that remembers, switch between three memory engines, inspect saved facts,
and clear conversations — all from one Tailwind-powered UI.

## What it uses

The UI is a thin client over the existing Express services. Every route is
proxied through this Next.js app (see `next.config.ts` rewrites) so there are no
CORS changes needed on the backends.

| Engine                         | Port   | Routes                                                                                 |
| ------------------------------ | ------ | -------------------------------------------------------------------------------------- |
| Short-term (Redis checkpoints) | `3000` | `POST /chat`, `GET/DELETE /history/:threadId`                                          |
| Long-term (Redis vector store) | `3001` | `POST /chat`, `GET/DELETE /history/:threadId`, `GET /memories`, `DELETE /memories/:id` |
| Pinecone (serverless vectors)  | `3002` | `POST /chat`, `GET/DELETE /history/:threadId`, `GET /memories`, `DELETE /memories/:id` |

The long-term and Pinecone engines require an `x-user-id` header; the UI sends it
automatically from the **User ID** field and scopes memories per user.

## Prerequisites

From the repository root, start the supporting services:

```bash
# Redis (used by all engines)
npm run redis:up

# Ollama with the embedding model (long-term + Pinecone)
ollama pull nomic-embed-text
```

Add your keys to `.env` at the repository root (`DEEPSEEK_API_KEY`,
`PINECONE_API_KEY` for the vector engine).

## Run the backends

```bash
# from the repository root
npm run dev        # starts short (3000), long (3001), vector (3002)
```

Or start a single engine: `npm run dev:short`, `npm run dev:long`,
`npm run dev:vector`.

## Run the frontend

```bash
cd frontend
npm install
npm run dev        # http://localhost:4000
```

> The frontend runs on port **4000** so it does not collide with the short-term
> backend on **3000**.

### Configuration

The proxy targets default to localhost. Override them with environment variables
(e.g. in `frontend/.env.local`) if your services live elsewhere:

```bash
SHORT_API_URL=http://localhost:3000
LONG_API_URL=http://localhost:3001
VECTOR_API_URL=http://localhost:3002
```

## Production build

```bash
cd frontend
npm run build
npm run start      # http://localhost:4000
```

## Notes

- The selected engine, user ID, and thread ID are remembered in
  `localStorage`, so a reload keeps your place.
- After each reply, the memory panel refreshes so newly saved facts appear
  immediately.
- Clearing a thread only removes that thread's conversation; saved long-term
  memories remain until you delete them individually.
