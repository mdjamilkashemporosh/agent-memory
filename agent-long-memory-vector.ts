import express, {
  type NextFunction,
  type Request,
  type Response,
} from "express";
import { createAgent, tool, type ToolRuntime } from "langchain";
import { ChatDeepSeek } from "@langchain/deepseek";
import { OllamaEmbeddings } from "@langchain/ollama";
import { RedisSaver } from "@langchain/langgraph-checkpoint-redis";
import { Pinecone } from "@pinecone-database/pinecone";
import type { BaseCheckpointSaver } from "@langchain/langgraph";
import type { BaseMessage } from "@langchain/core/messages";
import { randomUUID } from "node:crypto";
import { z } from "zod";

const REDIS_URL = process.env.REDIS_URL ?? "redis://localhost:6379";
const EMBED_DIMS = Number(process.env.EMBED_DIMS ?? 768);
const INDEX_NAME = process.env.PINECONE_INDEX ?? "agent-memory";
const IS_PROD = process.env.NODE_ENV === "production";

// ---------------------------------------------------------------------------
// Logging helpers
// ---------------------------------------------------------------------------
const logError = (context: string, err: unknown): void => {
  const e = err as {
    name?: string;
    message?: string;
    status?: number;
    statusCode?: number;
    cause?: unknown;
    stack?: string;
  };
  console.error(`\n[ERROR] ${context}`);
  console.error("  name:    ", e?.name);
  console.error("  message: ", e?.message ?? String(err));
  if (e?.status ?? e?.statusCode) {
    console.error("  status:  ", e.status ?? e.statusCode);
  }
  if (e?.cause) console.error("  cause:   ", e.cause);
  if (e?.stack) console.error(e.stack);
  console.error("");
};

const log = (msg: string, ...rest: unknown[]): void =>
  console.log(`[${new Date().toISOString()}] ${msg}`, ...rest);

const timed = async <T>(label: string, fn: () => Promise<T>): Promise<T> => {
  const t = performance.now();
  try {
    return await fn();
  } finally {
    log(`${label}: ${Math.round(performance.now() - t)}ms`);
  }
};

// Catch anything that slips through
process.on("unhandledRejection", (reason) =>
  logError("unhandledRejection", reason),
);
process.on("uncaughtException", (err) => logError("uncaughtException", err));

// ---------------------------------------------------------------------------
// Models
// ---------------------------------------------------------------------------
const model = new ChatDeepSeek({ model: "deepseek-chat", temperature: 0.3 });

const embeddings = new OllamaEmbeddings({
  model: process.env.EMBED_MODEL ?? "nomic-embed-text",
  baseUrl: process.env.OLLAMA_BASE_URL ?? "http://localhost:11434",
  keepAlive: "30m", // keep the embedding model loaded between requests
});

// ---------------------------------------------------------------------------
// Short-term memory: Redis checkpoints
// ---------------------------------------------------------------------------
const redisSaver = await RedisSaver.fromUrl(REDIS_URL, {
  defaultTTL: 60 * 24, // minutes
  refreshOnRead: true,
});
const checkpointer = redisSaver as unknown as BaseCheckpointSaver;

// ---------------------------------------------------------------------------
// Long-term memory: Pinecone
// ---------------------------------------------------------------------------
type MemStore = {
  put(namespace: string[], key: string, value: { text: string }): Promise<void>;
  search(
    namespace: string[],
    options?: { query?: string; limit?: number },
  ): Promise<Array<{ key: string; text: string; score?: number }>>;
  delete(namespace: string[], key: string): Promise<void>;
};

if (!process.env.PINECONE_API_KEY) {
  console.error("PINECONE_API_KEY is missing from .env");
  process.exit(1);
}

const pc = new Pinecone({ apiKey: process.env.PINECONE_API_KEY });

try {
  await pc.createIndex({
    name: INDEX_NAME,
    dimension: EMBED_DIMS, // must match the embedding model
    metric: "cosine",
    spec: { serverless: { cloud: "aws", region: "us-east-1" } },
    waitUntilReady: true,
    suppressConflicts: true, // no-op if the index already exists
  });
} catch (err) {
  logError(`pc.createIndex("${INDEX_NAME}")`, err);
  process.exit(1);
}

const indexModel = await pc.describeIndex(INDEX_NAME);
const index = pc.index({ host: indexModel.host });

// Startup self-test: proves vector writes work BEFORE the server accepts requests
try {
  const testNs = "__startup_check__";
  await index.upsert({
    records: [{ id: "startup-check", values: Array(EMBED_DIMS).fill(0.01) }],
    namespace: testNs,
  });
  await index.deleteOne({ id: "startup-check", namespace: testNs });
  log(
    `Pinecone self-test passed (index "${INDEX_NAME}" accepts vector writes)`,
  );
} catch (err) {
  logError(`Pinecone self-test failed on index "${INDEX_NAME}"`, err);
  console.error(
    [
      "The index rejects vector writes. Most likely it is a schema-based",
      "(Documents API) index. Fix:",
      `  1. Delete the index "${INDEX_NAME}" in the Pinecone console, OR`,
      "  2. Set PINECONE_INDEX=agent-memory-v2 (a new name) in .env",
      "Then restart. If it fails again with a new index, the SDK is creating",
      "schema indexes by default; create a classic vector index in the console",
      `(dimension ${EMBED_DIMS}, metric cosine) with that name instead.`,
    ].join("\n"),
  );
  process.exit(1);
}

// One Pinecone namespace per user keeps memories isolated
const nsName = (ns: string[]): string => ns.join("__");

const memStore: MemStore = {
  async put(ns, key, value) {
    const vector = await timed("embed (put)", () =>
      embeddings.embedQuery(value.text),
    );
    await timed("pinecone upsert", () =>
      index.upsert({
        records: [{ id: key, values: vector, metadata: { text: value.text } }],
        namespace: nsName(ns),
      }),
    );
  },

  async search(ns, options = {}) {
    const limit = options.limit ?? 5;
    const namespace = nsName(ns);

    if (options.query) {
      const q = options.query;
      const vector = await timed("embed (search)", () =>
        embeddings.embedQuery(q),
      );
      const res = await timed("pinecone query", () =>
        index.query({ vector, topK: limit, includeMetadata: true, namespace }),
      );
      return (res.matches ?? []).map((m) => ({
        key: m.id,
        text: String(m.metadata?.text ?? ""),
        score: m.score,
      }));
    }

    // No query: plain listing (list ids, then fetch their metadata)
    const listed = await index.listPaginated({ namespace, limit });
    const ids = (listed.vectors ?? [])
      .map((v) => v.id)
      .filter((id): id is string => typeof id === "string");
    if (ids.length === 0) return [];
    const fetched = await index.fetch({ ids, namespace });
    return ids.map((id) => ({
      key: id,
      text: String(fetched.records?.[id]?.metadata?.text ?? ""),
    }));
  },

  async delete(ns, key) {
    await index.deleteOne({ id: key, namespace: nsName(ns) });
  },
};

// ---------------------------------------------------------------------------
// Agent
// ---------------------------------------------------------------------------
const contextSchema = z.object({ userId: z.string() });
type AgentContext = z.infer<typeof contextSchema>;
type MemoryRuntime = ToolRuntime<unknown, AgentContext>;

type ChatBody = { userId?: string; threadId?: string; message?: string };
type ChatMessage = { role: "user" | "assistant"; content: string };
type AgentResult = { messages: BaseMessage[] };
type AgentState = { values?: { messages?: BaseMessage[] } };

const userNs = (userId: string): string[] => ["users", userId, "memories"];

// Tools never throw: errors are logged, and the model gets a short fixed
// message (so it doesn't retry in a loop or relay raw backend errors).
const saveMemory = tool(
  async ({ text }: { text: string }, runtime: MemoryRuntime) => {
    const userId = runtime.context.userId;
    try {
      log(`save_memory user=${userId} text="${text}"`);
      await memStore.put(userNs(userId), randomUUID(), { text });
      return "Saved.";
    } catch (err) {
      logError(`save_memory failed (user=${userId})`, err);
      return "Memory save failed (see server logs). Do not retry.";
    }
  },
  {
    name: "save_memory",
    description:
      "Save a durable fact about the user (name, preferences, goals, etc.) " +
      "so it can be recalled in future conversations. Do not save trivia.",
    schema: z.object({
      text: z.string().describe("The fact, written as a short sentence"),
    }),
  },
);

const searchMemory = tool(
  async ({ query }: { query: string }, runtime: MemoryRuntime) => {
    const userId = runtime.context.userId;
    try {
      log(`search_memory user=${userId} query="${query}"`);
      const hits = await memStore.search(userNs(userId), { query, limit: 5 });
      log(`search_memory returned ${hits.length} hit(s)`);
      return hits.length
        ? hits.map((h) => `- ${h.text}`).join("\n")
        : "No relevant memories found.";
    } catch (err) {
      logError(`search_memory failed (user=${userId})`, err);
      return "Memory search failed (see server logs). Continue without it.";
    }
  },
  {
    name: "search_memory",
    description: "Search saved long-term memories about the user.",
    schema: z.object({ query: z.string() }),
  },
);

const agent = createAgent({
  model,
  tools: [saveMemory, searchMemory],
  contextSchema,
  checkpointer,
  systemPrompt:
    "You are a helpful assistant with long-term memory. " +
    "Call search_memory ONLY when the user's request depends on personal " +
    "context (preferences, allergies, name, location, past facts). " +
    "Do not search for general questions or greetings. " +
    "Call save_memory ONLY when the user states a lasting fact or preference.",
});

const threadKey = (userId: string, threadId: string): string =>
  `${userId}__${threadId}`;

const runOpts = (userId: string, threadId: string) => ({
  configurable: { thread_id: threadKey(userId, threadId) },
  context: { userId },
});

// ---------------------------------------------------------------------------
// Message helpers
// ---------------------------------------------------------------------------
const contentToText = (content: BaseMessage["content"]): string => {
  if (typeof content === "string") return content;
  return content
    .map((part) =>
      typeof part === "object" && "text" in part ? String(part.text) : "",
    )
    .join("");
};

const toChatHistory = (messages: BaseMessage[] = []): ChatMessage[] => {
  const out: ChatMessage[] = [];
  for (const m of messages) {
    const type = m.getType();
    if (type !== "human" && type !== "ai") continue;
    const content = contentToText(m.content);
    if (content.trim() === "") continue;
    out.push({ role: type === "human" ? "user" : "assistant", content });
  }
  return out;
};

const errorBody = (message: string, err: unknown) =>
  IS_PROD
    ? { error: message }
    : { error: message, detail: (err as Error)?.message ?? String(err) };

// ---------------------------------------------------------------------------
// API
// ---------------------------------------------------------------------------
const app = express();
app.use(express.json());

// Request log: method, path, status, duration
app.use((req: Request, res: Response, next: NextFunction): void => {
  const start = performance.now();
  res.on("finish", () => {
    log(
      `${req.method} ${req.originalUrl} -> ${res.statusCode} ` +
        `(${Math.round(performance.now() - start)}ms)`,
    );
  });
  next();
});

const getUserId = (req: Request): string | undefined => {
  const fromHeader = req.header("x-user-id");
  const fromBody =
    typeof (req.body as ChatBody | undefined)?.userId === "string"
      ? (req.body as ChatBody).userId
      : undefined;
  const fromQuery =
    typeof req.query.userId === "string" ? req.query.userId : undefined;
  return (fromHeader ?? fromBody ?? fromQuery)?.trim() || undefined;
};

app.use((req: Request, res: Response, next: NextFunction): void => {
  const userId = getUserId(req);
  if (!userId) {
    res.status(400).json({
      error: "userId is required (x-user-id header, body, or query)",
    });
    return;
  }
  res.locals.userId = userId;
  next();
});

app.post("/chat", async (req: Request, res: Response): Promise<void> => {
  const userId = res.locals.userId as string;
  const { threadId, message } = (req.body ?? {}) as ChatBody;
  if (!threadId || !message) {
    res.status(400).json({ error: "threadId and message are required" });
    return;
  }
  try {
    const result = (await timed("agent total", () =>
      agent.invoke(
        { messages: [{ role: "user", content: message }] },
        runOpts(userId, threadId),
      ),
    )) as unknown as AgentResult;
    const last = result.messages.at(-1);
    res.json({ threadId, reply: last ? contentToText(last.content) : "" });
  } catch (err) {
    logError(`POST /chat failed (user=${userId} thread=${threadId})`, err);
    res.status(500).json(errorBody("Chat failed", err));
  }
});

app.get(
  "/history/:threadId",
  async (req: Request<{ threadId: string }>, res: Response): Promise<void> => {
    const userId = res.locals.userId as string;
    const { threadId } = req.params;
    try {
      const state = (await agent.getState({
        configurable: { thread_id: threadKey(userId, threadId) },
      })) as unknown as AgentState;
      res.json({
        threadId,
        messages: toChatHistory(state.values?.messages ?? []),
      });
    } catch (err) {
      logError(`GET /history failed (user=${userId} thread=${threadId})`, err);
      res.status(500).json(errorBody("Could not load history", err));
    }
  },
);

app.delete(
  "/history/:threadId",
  async (req: Request<{ threadId: string }>, res: Response): Promise<void> => {
    const userId = res.locals.userId as string;
    const { threadId } = req.params;
    try {
      await redisSaver.deleteThread(threadKey(userId, threadId));
      res.json({ deleted: threadId });
    } catch (err) {
      logError(
        `DELETE /history failed (user=${userId} thread=${threadId})`,
        err,
      );
      res.status(500).json(errorBody("Could not delete thread", err));
    }
  },
);

app.get("/memories", async (_req: Request, res: Response): Promise<void> => {
  const userId = res.locals.userId as string;
  try {
    const items = await memStore.search(userNs(userId), { limit: 100 });
    res.json(items.map((i) => ({ id: i.key, text: i.text })));
  } catch (err) {
    logError(`GET /memories failed (user=${userId})`, err);
    res.status(500).json(errorBody("Could not load memories", err));
  }
});

app.delete(
  "/memories/:id",
  async (req: Request<{ id: string }>, res: Response): Promise<void> => {
    const userId = res.locals.userId as string;
    try {
      await memStore.delete(userNs(userId), req.params.id);
      res.json({ deleted: req.params.id });
    } catch (err) {
      logError(
        `DELETE /memories failed (user=${userId} id=${req.params.id})`,
        err,
      );
      res.status(500).json(errorBody("Could not delete memory", err));
    }
  },
);

// Last-resort Express error handler (e.g. invalid JSON body)
app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
  logError(`Unhandled error on ${req.method} ${req.originalUrl}`, err);
  res.status(500).json(errorBody("Internal server error", err));
});

const PORT = Number(process.env.PORT ?? 3002);
app.listen(PORT, () => log(`Listening on http://localhost:${PORT}`));
