# Agent Memory

Short-term, long-term, and vector memory for tool-calling agents — plus a
Next.js console to drive all three.

This repository is a small, readable reference implementation. It shows how the
pieces connect end to end: an HTTP request, a LangChain/LangGraph agent turn,
memory reads and writes, and a rendered conversation. There are three
interchangeable memory engines, each its own Express process, and one client
that can switch between them.

> Not hardened for production. See [Scope](#scope) before exposing anything.

## Architecture

```mermaid
flowchart TB
  Browser["Next.js console :4000"]
  Proxy["Same-origin proxy (rewrites)"]
  Short["Short-term agent :3000"]
  Long["Long-term agent :3001"]
  Vector["Pinecone agent :3002"]
  Redis[("Redis")]
  Pinecone[("Pinecone")]
  Ollama["Ollama embeddings"]
  DeepSeek["DeepSeek chat API"]

  Browser --> Proxy
  Proxy --> Short
  Proxy --> Long
  Proxy --> Vector
  Short --> Redis
  Short --> DeepSeek
  Long --> Redis
  Long --> Ollama
  Long --> DeepSeek
  Vector --> Redis
  Vector --> Pinecone
  Vector --> Ollama
  Vector --> DeepSeek
```

## Demo 
<img width="1836" height="861" alt="image" src="https://github.com/user-attachments/assets/d7fd7e4b-6989-4a9d-8102-8bb2d80d1ba5" />

## Memory engines

| Engine     | Entry point                   | Port   | Storage                          | User scoping      |
| ---------- | ----------------------------- | ------ | -------------------------------- | ----------------- |
| Short-term | `agent-short-memory-redis.ts` | `3000` | Redis checkpoints (TTL, 24h)     | Per thread        |
| Long-term  | `agent-long-memory-redis.ts`  | `3001` | Redis vector store + checkpoints | Per user + thread |
| Vector     | `agent-long-memory-vector.ts` | `3002` | Pinecone + Redis checkpoints     | Per user + thread |

All three use DeepSeek (`deepseek-chat`) for the agent turn. The two long-term
engines use local Ollama embeddings (`nomic-embed-text`, 768 dims) to index and
recall facts.

The long-term and vector engines expose the same API and require an `x-user-id`
header. Thread IDs are namespaced by user, so one user cannot reach another
user's conversations.

## Requirements

- **Node.js 20.9+** (the scripts use `tsx`, `--env-file`, and top-level `await`)
- **Redis 7** reachable at `REDIS_URL`
- **Ollama** with the `nomic-embed-text` model (long-term and vector engines)
- A **DeepSeek** API key
- A **Pinecone** API key and index (vector engine only)

## Setup

```bash
# 1. Install backend dependencies
npm install

# 2. Create your env file
cp .env.example .env
# then fill in DEEPSEEK_API_KEY (and PINECONE_API_KEY for the vector engine)

# 3. Start Redis
docker run -d --name agent-memory-redis -p 6379:6379 redis:7

# 4. Pull the embedding model (long-term + vector)
ollama pull nomic-embed-text
```

### Environment variables

| Variable           | Used by           | Default / notes                |
| ------------------ | ----------------- | ------------------------------ |
| `DEEPSEEK_API_KEY` | all engines       | Required                       |
| `REDIS_URL`        | all engines       | `redis://localhost:6379`       |
| `OLLAMA_BASE_URL`  | long-term, vector | `http://localhost:11434`       |
| `EMBED_MODEL`      | long-term, vector | `nomic-embed-text`             |
| `EMBED_DIMS`       | vector            | `768` (must match the model)   |
| `PINECONE_API_KEY` | vector            | Required for the vector engine |
| `PINECONE_INDEX`   | vector            | `agent-memory`                 |

> The `redis:up` / `redis:down` scripts assume a `docker-compose.yml` is
> present. If you don't have one, use the `docker run` command above.

## Run the backends

```bash
# All three, with file watching
npm run dev

# Or one at a time
npm run short      # http://localhost:3000
npm run long       # http://localhost:3001
npm run vector     # http://localhost:3002
```

Other scripts:

```bash
npm run all         # all three without watch
npm run typecheck   # tsc --noEmit
```

## Run the console

The frontend lives in `frontend/` and runs on **port 4000** so it does not
collide with the short-term engine on port 3000.

```bash
cd frontend
npm install
npm run dev        # http://localhost:4000
```

The console drives all three engines:

- switch between short-term, long-term, and vector memory
- set a user ID and thread ID (persisted in `localStorage`)
- chat, reload history, and clear a thread
- inspect saved memories and delete individual facts
- loading, streaming-adjacent (typing), error, empty, and reset states
- same-origin proxy through Next.js rewrites — no CORS changes needed

See [`frontend/README.md`](frontend/README.md) for details.

## API

Short-term engine (`:3000`):

| Method   | Path                 | Body / notes            |
| -------- | -------------------- | ----------------------- |
| `POST`   | `/chat`              | `{ threadId, message }` |
| `GET`    | `/history/:threadId` |                         |
| `DELETE` | `/history/:threadId` |                         |

Long-term (`:3001`) and vector (`:3002`) engines add memories and require the
`x-user-id` header on every route:

| Method   | Path                 | Body / notes                          |
| -------- | -------------------- | ------------------------------------- |
| `POST`   | `/chat`              | `{ threadId, message }` + `x-user-id` |
| `GET`    | `/history/:threadId` | + `x-user-id`                         |
| `DELETE` | `/history/:threadId` | + `x-user-id`                         |
| `GET`    | `/memories`          | + `x-user-id`                         |
| `DELETE` | `/memories/:id`      | + `x-user-id`                         |

Example:

```bash
# Save a fact, then recall it from a new thread
curl -s -X POST localhost:3001/chat \
  -H "Content-Type: application/json" -H "x-user-id: bob" \
  -d '{"threadId":"t1","message":"Please remember I am vegetarian and live in Pabna."}'

curl -s localhost:3001/memories -H "x-user-id: bob"
```

## Scope

This repository is reference infrastructure. It shows how the pieces connect —
request, agent turn, memory read/write, translation to a store, and rendering —
and does that part end to end. Everything past that point is intentionally left
to you.

### Handled here

- Three independent memory engines — Redis checkpoint short-term, Redis vector
  long-term, and Pinecone vector long-term — each an Express service with a
  consistent API.
- Agent wiring with LangChain/LangGraph: DeepSeek chat model, tool calling
  (`save_memory`, `search_memory`), per-thread checkpointing, and per-user
  namespaced memory.
- User scoping: `x-user-id` is required by the long-term engines, and thread keys
  are prefixed by user so conversations don't cross.
- A complete client console: engine switching, session management, chat with
  history and clear, memory inspection and deletion, error/loading/empty states,
  responsive layout, and focus/screen-reader affordances.
- Same-origin proxying through Next.js rewrites, documented in
  `frontend/next.config.ts`.
- Local run scripts for all three services plus the frontend.

### Left to you

- **Security.** No authentication, authorization, CSRF protection, rate limiting,
  CSP, or secret rotation. The memory and history routes trust the `x-user-id`
  header — anyone who can reach the service can read or delete another user's data
  by changing that header. Securing it is your responsibility.
- **Persistence.** Redis and Pinecone hold long-term memory, but there is no
  schema, migration, backup, or retention policy. Short-term checkpoints expire via
  TTL. Deleting a thread or memory is immediate and irreversible.
- **Multi-user and concurrency.** One process per engine, no tenant isolation
  beyond the header convention, and no queue, backpressure, or per-user limits.
- **Deployment.** No container image, reverse proxy, TLS, or platform
  configuration. Local development only. The console is pinned to port 4000
  because the short-term engine uses port 3000.
- **Observability and cost control.** No tracing, metrics, or alerting. LLM and
  embedding token usage is neither surfaced nor enforced.
- **Robustness and testing.** No automated test suite. Agent output can vary
  between runs, and memory recall depends on your embedding model and index
  settings.
- **Beyond the included engines.** Custom memory backends, hybrid retrieval,
  reranking, summarization/compaction, and multi-agent orchestration are not
  wired.

Treat this as a reference for the wiring, not as something to expose unchanged.

## Project structure

```
agent-memory/
├── agent-short-memory-redis.ts     # short-term engine (Redis checkpoints)
├── agent-long-memory-redis.ts      # long-term engine (Redis vector store)
├── agent-long-memory-vector.ts     # long-term engine (Pinecone)
├── package.json                    # backend scripts
├── tsconfig.json                   # backend type-check config
└── frontend/                       # Next.js console (port 4000)
    ├── app/                        # routes, layout, theme
    ├── components/                 # config / chat / memory panels
    ├── lib/                        # backend definitions + API client
    └── next.config.ts              # proxy rewrites to the engines
```

## Contributing

Guidelines, local checks, and the PR checklist are in
[`CONTRIBUTING.md`](CONTRIBUTING.md).

## License

[MIT](LICENSE)
