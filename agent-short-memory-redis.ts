import express, { type Request, type Response } from "express";
import { createAgent, tool } from "langchain";
import { ChatDeepSeek } from "@langchain/deepseek";
import { RedisSaver } from "@langchain/langgraph-checkpoint-redis";
import type { BaseMessage } from "@langchain/core/messages";
import { z } from "zod";

// --- Tool ---
const getWeather = tool(
  async ({ city }: { city: string }) => `It's always sunny in ${city}!`,
  {
    name: "get_weather",
    description: "Get the weather for a city",
    schema: z.object({ city: z.string() }),
  },
);

// --- Redis memory ---
const checkpointer = await RedisSaver.fromUrl(
  process.env.REDIS_URL ?? "redis://localhost:6379",
  { defaultTTL: 60 * 24, refreshOnRead: true }, // 24h, in minutes
);

// --- Agent with DeepSeek ---
const model = new ChatDeepSeek({
  model: "deepseek-chat",
  temperature: 0.3,
});

const agent = createAgent({ model, tools: [getWeather], checkpointer });

// --- Types ---
type ChatBody = { threadId?: string; message?: string };
type ChatMessage = { role: "user" | "assistant"; content: string };
type AgentResult = { messages: BaseMessage[] };
type AgentState = { values?: { messages?: BaseMessage[] } };

// --- Helpers ---
const cfg = (threadId: string) => ({ configurable: { thread_id: threadId } });

// Message content can be a string or an array of content blocks
const contentToText = (content: BaseMessage["content"]): string => {
  if (typeof content === "string") return content;
  return content
    .map((part) =>
      typeof part === "object" && "text" in part ? String(part.text) : "",
    )
    .join("");
};

// Keep only user/assistant messages that have visible text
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

// Send a message
app.post("/chat", async (req: Request, res: Response): Promise<void> => {
  const { threadId, message } = (req.body ?? {}) as ChatBody;
  if (!threadId || !message) {
    res.status(400).json({ error: "threadId and message are required" });
    return;
  }
  try {
    const result = (await agent.invoke(
      { messages: [{ role: "user", content: message }] },
      cfg(threadId),
    )) as unknown as AgentResult;

    const last = result.messages.at(-1);
    const reply = last ? contentToText(last.content) : "";
    res.json({ threadId, reply });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Chat failed" });
  }
});

// Get conversation history
app.get(
  "/history/:threadId",
  async (req: Request<{ threadId: string }>, res: Response): Promise<void> => {
    try {
      const { threadId } = req.params;
      const state = (await agent.getState(
        cfg(threadId),
      )) as unknown as AgentState;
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

// Clear a conversation
app.delete(
  "/history/:threadId",
  async (req: Request<{ threadId: string }>, res: Response): Promise<void> => {
    try {
      const { threadId } = req.params;
      await checkpointer.deleteThread(threadId);
      res.json({ deleted: threadId });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: "Could not delete thread" });
    }
  },
);

const PORT = Number(3000);
app.listen(PORT, () => console.log(`Listening on http://localhost:${PORT}`));
