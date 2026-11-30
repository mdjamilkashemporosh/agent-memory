export type BackendId = "short" | "long" | "vector";

export type HttpMethod = "GET" | "POST" | "DELETE";

export type Endpoint = {
  method: HttpMethod;
  path: string;
};

export type MemoryEngine = {
  id: BackendId;
  name: string;
  tagline: string;
  description: string;
  /** Local port the Express server listens on. */
  port: number;
  /** Whether every request must include an `x-user-id` header. */
  requiresUser: boolean;
  /** Whether the engine exposes the long-term `/memories` routes. */
  hasMemories: boolean;
  /** Tailwind gradient stops for the engine accent. */
  gradient: string;
  /** Tailwind text color matching the accent. */
  text: string;
  /** Tailwind ring color matching the accent. */
  ring: string;
  /** Tailwind background tint matching the accent. */
  tint: string;
  endpoints: Endpoint[];
};

const SHORT_ENDPOINTS: Endpoint[] = [
  { method: "POST", path: "/chat" },
  { method: "GET", path: "/history/:threadId" },
  { method: "DELETE", path: "/history/:threadId" },
];

const MEMORY_ENDPOINTS: Endpoint[] = [
  { method: "POST", path: "/chat" },
  { method: "GET", path: "/history/:threadId" },
  { method: "DELETE", path: "/history/:threadId" },
  { method: "GET", path: "/memories" },
  { method: "DELETE", path: "/memories/:id" },
];

export const BACKENDS: readonly MemoryEngine[] = [
  {
    id: "short",
    name: "Short-term",
    tagline: "Redis checkpoints",
    description:
      "Per-thread conversation memory kept in Redis checkpoints. It expires automatically after a day.",
    port: 3000,
    requiresUser: false,
    hasMemories: false,
    gradient: "from-cyan-500 to-sky-600",
    text: "text-cyan-300",
    ring: "ring-cyan-400/40",
    tint: "bg-cyan-400/10",
    endpoints: SHORT_ENDPOINTS,
  },
  {
    id: "long",
    name: "Long-term",
    tagline: "Redis vector store",
    description:
      "Durable per-user facts stored in a Redis vector index and recalled with semantic search.",
    port: 3001,
    requiresUser: true,
    hasMemories: true,
    gradient: "from-indigo-500 to-violet-600",
    text: "text-indigo-300",
    ring: "ring-indigo-400/40",
    tint: "bg-indigo-400/10",
    endpoints: MEMORY_ENDPOINTS,
  },
  {
    id: "vector",
    name: "Pinecone",
    tagline: "Serverless vectors",
    description:
      "Durable per-user facts stored in a Pinecone serverless index and recalled with semantic search.",
    port: 3002,
    requiresUser: true,
    hasMemories: true,
    gradient: "from-emerald-500 to-teal-600",
    text: "text-emerald-300",
    ring: "ring-emerald-400/40",
    tint: "bg-emerald-400/10",
    endpoints: MEMORY_ENDPOINTS,
  },
];

export const getBackend = (id: BackendId): MemoryEngine =>
  BACKENDS.find((engine) => engine.id === id) ?? BACKENDS[0];

export const isBackendId = (value: unknown): value is BackendId =>
  value === "short" || value === "long" || value === "vector";
