import type { BackendId } from "./backends";

export type ChatRole = "user" | "assistant";

export type ChatMessage = {
  role: ChatRole;
  content: string;
};

export type MemoryItem = {
  id: string;
  text: string;
};

/** Each backend is proxied through this Next.js app to avoid CORS. */
const PREFIX: Record<BackendId, string> = {
  short: "/api/short",
  long: "/api/long",
  vector: "/api/vector",
};

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

type RequestOptions = {
  method?: "GET" | "POST" | "DELETE";
  body?: unknown;
  userId?: string;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const parseJson = (text: string): unknown => {
  if (!text) return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
};

async function request<T>(
  backend: BackendId,
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  if (options.userId) headers["x-user-id"] = options.userId;

  let response: Response;
  try {
    response = await fetch(`${PREFIX[backend]}${path}`, {
      method: options.method ?? "GET",
      headers,
      body:
        options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new ApiError(
      "Could not reach the server. Is the backend running?",
      0,
    );
  }

  const data = parseJson(await response.text());

  if (!response.ok) {
    const message =
      isRecord(data) && typeof data.error === "string"
        ? data.error
        : `Request failed with status ${response.status}`;
    throw new ApiError(message, response.status);
  }

  return data as T;
}

const isChatMessage = (value: unknown): value is ChatMessage =>
  isRecord(value) &&
  (value.role === "user" || value.role === "assistant") &&
  typeof value.content === "string";

export async function sendChat(
  backend: BackendId,
  input: { threadId: string; message: string; userId?: string },
): Promise<string> {
  const data = await request<{ reply?: unknown }>(backend, "/chat", {
    method: "POST",
    body: { threadId: input.threadId, message: input.message },
    userId: input.userId,
  });
  return typeof data?.reply === "string" ? data.reply : "";
}

export async function getHistory(
  backend: BackendId,
  input: { threadId: string; userId?: string },
): Promise<ChatMessage[]> {
  const data = await request<{ messages?: unknown }>(
    backend,
    `/history/${encodeURIComponent(input.threadId)}`,
    { userId: input.userId },
  );
  const raw = Array.isArray(data?.messages) ? data.messages : [];
  return raw
    .filter(isChatMessage)
    .map((message) => ({ role: message.role, content: message.content }));
}

export async function clearHistory(
  backend: BackendId,
  input: { threadId: string; userId?: string },
): Promise<void> {
  await request<{ deleted?: unknown }>(
    backend,
    `/history/${encodeURIComponent(input.threadId)}`,
    { method: "DELETE", userId: input.userId },
  );
}

export async function getMemories(
  backend: BackendId,
  input: { userId: string },
): Promise<MemoryItem[]> {
  const data = await request<unknown>(backend, "/memories", {
    userId: input.userId,
  });
  if (!Array.isArray(data)) return [];
  return data
    .filter(isRecord)
    .map((item) => ({
      id: typeof item.id === "string" ? item.id : "",
      text: typeof item.text === "string" ? item.text : "",
    }))
    .filter((memory) => memory.id.length > 0);
}

export async function deleteMemory(
  backend: BackendId,
  input: { id: string; userId: string },
): Promise<void> {
  await request<{ deleted?: unknown }>(
    backend,
    `/memories/${encodeURIComponent(input.id)}`,
    { method: "DELETE", userId: input.userId },
  );
}
