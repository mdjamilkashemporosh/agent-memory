import express, {
  type NextFunction,
  type Request,
  type Response,
} from "express";
import { createAgent, tool, type ToolRuntime } from "langchain";
import { ChatDeepSeek } from "@langchain/deepseek";
import { OllamaEmbeddings } from "@langchain/ollama";
import { RedisSaver } from "@langchain/langgraph-checkpoint-redis";
import { RedisStore } from "@langchain/langgraph-checkpoint-redis/store";
import type { BaseStore, BaseCheckpointSaver } from "@langchain/langgraph";
import type { BaseMessage } from "@langchain/core/messages";
import { randomUUID } from "node:crypto";
import { z } from "zod";

const REDIS_URL = process.env.REDIS_URL ?? "redis://localhost:6379";

// --- Minimal store shape used by our code (avoids BaseStore version clashes) ---
type MemStore = {
  put(
    namespace: string[],
    key: string,
    value: Record<string, unknown>,
  ): Promise<void>;
  search(
    namespace: string[],
    options?: { query?: string; limit?: number },
  ): Promise<Array<{ key: string; value: Record<string, unknown> }>>;
  delete(namespace: string[], key: string): Promise<void>;
};

// --- Chat model: DeepSeek ---
const model = new ChatDeepSeek({
  model: "deepseek-chat", // supports tool calling
  temperature: 0.3, // reads DEEPSEEK_API_KEY from env
});

// --- Embeddings: local Ollama (DeepSeek has no embeddings API) ---
const embeddings = new OllamaEmbeddings({
  model: "nomic-embed-text",
  baseUrl: "http://localhost:11434",
});

// --- Short-term memory: per-thread checkpoints ---
const redisSaver = await RedisSaver.fromUrl(REDIS_URL, {
  defaultTTL: 60 * 24, // minutes
  refreshOnRead: true,
});
const checkpointer = redisSaver as unknown as BaseCheckpointSaver;

// --- Long-term memory: per-user vector store (no TTL) ---
const redisStore = await RedisStore.fromConnString(REDIS_URL, {
  index: {
    dims: 768, // nomic-embed-text = 768
    embed: embeddings,
    distanceType: "cosine",
    fields: ["text"],
  },
});

// For createAgent: shim start/stop required by newer BaseStore
const store = Object.assign(redisStore, {
  start: async (): Promise<void> => {},
  stop: async (): Promise<void> => {},
}) as unknown as BaseStore;

// For our own code (API routes): minimal typed view of the same store
const memStore = redisStore as unknown as MemStore;

// --- Runtime context: data passed per request, available inside tools ---
const contextSchema = z.object({ userId: z.string() });
type AgentContext = z.infer<typeof contextSchema>;
type MemoryRuntime = ToolRuntime<unknown, AgentContext>;

// --- Types ---
type ChatBody = { userId?: string; threadId?: string; message?: string };
type ChatMessage = { role: "user" | "assistant"; content: string };
type AgentResult = { messages: BaseMessage[] };
type AgentState = { values?: { messages?: BaseMessage[] } };
type MemoryValue = { text?: string };

// --- Memory helpers ---
const userNs = (userId: string): string[] => ["users", userId, "memories"];

const memoryCtx = (
  runtime: MemoryRuntime,
): { store: MemStore; ns: string[] } => {
  const s = runtime.store as unknown as MemStore | null | undefined;
  if (!s) throw new Error("Memory store is not available");
  return { store: s, ns: userNs(runtime.context.userId) };
};

// --- Tools ---
const saveMemory = tool(
  async ({ text }: { text: string }, runtime: MemoryRuntime) => {
    const { store, ns } = memoryCtx(runtime);
    await store.put(ns, randomUUID(), { text });
    return "Saved.";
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
    const { store, ns } = memoryCtx(runtime);
    const hits = await store.search(ns, { query, limit: 5 });
    return hits.length
      ? hits.map((h) => `- ${(h.value as MemoryValue).text ?? ""}`).join("\n")
      : "No relevant memories found.";
  },
  {
    name: "search_memory",
    description: "Search saved long-term memories about the user.",
    schema: z.object({ query: z.string() }),
  },
);

// --- Agent ---
const agent = createAgent({
  model,
  tools: [saveMemory, searchMemory],
  contextSchema, // declares the shape of runtime.context
  checkpointer,
  store,
  systemPrompt:
    "You are a helpful assistant with long-term memory. At the start of a " +
    "conversation, and whenever personal context could help, call search_memory. " +
    "When the user shares a lasting fact or preference, call save_memory.",
});

// Thread IDs are scoped per user so users can't access each other's threads.
const threadKey = (userId: string, threadId: string): string =>
  `${userId}__${threadId}`;

// thread_id -> configurable (checkpointer), userId -> context (tools)
const runOpts = (userId: string, threadId: string) => ({
  configurable: { thread_id: threadKey(userId, threadId) },
  context: { userId },
});

// --- Message helpers ---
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

// --- API ---
const app = express();
app.use(express.json());

// Read userId sent by the frontend: header > body > query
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

// Every route requires a userId from the frontend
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

// Chat
app.post("/chat", async (req: Request, res: Response): Promise<void> => {
  const userId = res.locals.userId as string;
  const { threadId, message } = (req.body ?? {}) as ChatBody;
  if (!threadId || !message) {
    res.status(400).json({ error: "threadId and message are required" });
    return;
  }
  try {
    const result = (await agent.invoke(
      { messages: [{ role: "user", content: message }] },
      runOpts(userId, threadId),
    )) as unknown as AgentResult;

    const last = result.messages.at(-1);
    res.json({ threadId, reply: last ? contentToText(last.content) : "" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Chat failed" });
  }
});

// Short-term: conversation history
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
      console.error(err);
      res.status(500).json({ error: "Could not load history" });
    }
  },
);

// Short-term: clear a conversation
app.delete(
  "/history/:threadId",
  async (req: Request<{ threadId: string }>, res: Response): Promise<void> => {
    const userId = res.locals.userId as string;
    const { threadId } = req.params;
    try {
      await redisSaver.deleteThread(threadKey(userId, threadId));
      res.json({ deleted: threadId });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: "Could not delete thread" });
    }
  },
);

// Long-term: list the user's memories
app.get("/memories", async (_req: Request, res: Response): Promise<void> => {
  const userId = res.locals.userId as string;
  try {
    const items = await memStore.search(userNs(userId), { limit: 100 });
    res.json(
      items.map((i) => ({
        id: i.key,
        text: (i.value as MemoryValue).text ?? "",
      })),
    );
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Could not load memories" });
  }
});

// Long-term: delete one memory
app.delete(
  "/memories/:id",
  async (req: Request<{ id: string }>, res: Response): Promise<void> => {
    const userId = res.locals.userId as string;
    try {
      await memStore.delete(userNs(userId), req.params.id);
      res.json({ deleted: req.params.id });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: "Could not delete memory" });
    }
  },
);

const PORT = Number(3001);
app.listen(PORT, () => console.log(`Listening on http://localhost:${PORT}`));
