"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  clearHistory,
  deleteMemory,
  getHistory,
  getMemories,
  sendChat,
  type ChatMessage,
  type MemoryItem,
} from "@/lib/api";
import { getBackend, isBackendId, type BackendId } from "@/lib/backends";
import { ConfigPanel } from "./config-panel";
import { ChatPanel } from "./chat-panel";
import { MemoryPanel } from "./memory-panel";
import { SparklesIcon } from "./icons";

const STORAGE_KEYS = {
  backend: "agent-memory.backend",
  userId: "agent-memory.userId",
  threadId: "agent-memory.threadId",
} as const;

const DEFAULT_USER_ID = "demo-user";
const DEFAULT_THREAD_ID = "main";

const toErrorText = (error: unknown): string =>
  error instanceof Error
    ? error.message
    : "Something went wrong. Please try again.";

export function ChatApp() {
  const [hydrated, setHydrated] = useState(false);
  const [backendId, setBackendId] = useState<BackendId>("long");
  const [userId, setUserId] = useState(DEFAULT_USER_ID);
  const [threadId, setThreadId] = useState(DEFAULT_THREAD_ID);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [input, setInput] = useState("");

  const [isLoadingSession, setIsLoadingSession] = useState(false);
  const [isLoadingMemories, setIsLoadingMemories] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [deletingMemoryId, setDeletingMemoryId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const historySeq = useRef(0);
  const memorySeq = useRef(0);
  const busyRef = useRef(false);

  const backend = getBackend(backendId);
  const userReady = !backend.requiresUser || userId.trim().length > 0;
  const sessionReady = userReady && threadId.trim().length > 0;
  const canSend = sessionReady && input.trim().length > 0 && !isSending;

  // Restore the last session from localStorage after hydration. Reading
  // storage must happen after the first render, so syncing state here is
  // intentional.
  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect */
    try {
      const storedBackend = localStorage.getItem(STORAGE_KEYS.backend);
      if (isBackendId(storedBackend)) setBackendId(storedBackend);

      const storedUser = localStorage.getItem(STORAGE_KEYS.userId);
      if (storedUser) setUserId(storedUser);

      const storedThread = localStorage.getItem(STORAGE_KEYS.threadId);
      if (storedThread) setThreadId(storedThread);
    } catch {
      // Ignore storage access errors (e.g. private mode).
    }
    setHydrated(true);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);

  // Persist the current session.
  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEYS.backend, backendId);
      localStorage.setItem(STORAGE_KEYS.userId, userId);
      localStorage.setItem(STORAGE_KEYS.threadId, threadId);
    } catch {
      // Ignore storage access errors.
    }
  }, [hydrated, backendId, userId, threadId]);

  const refreshHistory = useCallback(async () => {
    if (busyRef.current) return;
    const seq = ++historySeq.current;
    const uid = userId.trim();
    const tid = threadId.trim();

    if (!tid || (backend.requiresUser && !uid)) {
      setMessages([]);
      setIsLoadingSession(false);
      return;
    }

    setIsLoadingSession(true);
    try {
      const history = await getHistory(backend.id, {
        threadId: tid,
        userId: backend.requiresUser ? uid : undefined,
      });
      if (historySeq.current === seq) {
        setMessages(history);
        setError(null);
      }
    } catch (err) {
      if (historySeq.current === seq) setError(toErrorText(err));
    } finally {
      if (historySeq.current === seq) setIsLoadingSession(false);
    }
  }, [backend, userId, threadId]);

  const refreshMemories = useCallback(async () => {
    const seq = ++memorySeq.current;
    const uid = userId.trim();

    if (!backend.hasMemories || !uid) {
      setMemories([]);
      setIsLoadingMemories(false);
      return;
    }

    setIsLoadingMemories(true);
    try {
      const items = await getMemories(backend.id, { userId: uid });
      if (memorySeq.current === seq) setMemories(items);
    } catch (err) {
      if (memorySeq.current === seq) setError(toErrorText(err));
    } finally {
      if (memorySeq.current === seq) setIsLoadingMemories(false);
    }
  }, [backend, userId]);

  // Reload history + memories (debounced) when the session changes.
  useEffect(() => {
    if (!hydrated) return;
    const timer = setTimeout(() => {
      setError(null);
      void refreshHistory();
      void refreshMemories();
    }, 300);
    return () => clearTimeout(timer);
  }, [hydrated, refreshHistory, refreshMemories]);

  const handleSelectBackend = useCallback(
    (id: BackendId) => {
      if (id === backendId) return;
      historySeq.current += 1;
      memorySeq.current += 1;
      setMessages([]);
      setMemories([]);
      setError(null);
      setBackendId(id);
    },
    [backendId],
  );

  const handleNewThread = useCallback(() => {
    const id = `thread-${crypto.randomUUID().slice(0, 8)}`;
    setThreadId(id);
  }, []);

  const handleReload = useCallback(() => {
    void refreshHistory();
    void refreshMemories();
  }, [refreshHistory, refreshMemories]);

  const handleSend = useCallback(async () => {
    const text = input.trim();
    if (!text || busyRef.current) return;

    const uid = userId.trim();
    const tid = threadId.trim();
    if (!tid) {
      setError("Please choose a thread ID.");
      return;
    }
    if (backend.requiresUser && !uid) {
      setError("Please enter a user ID to use this engine.");
      return;
    }

    busyRef.current = true;
    historySeq.current += 1; // cancel any in-flight history load
    setError(null);
    setInput("");
    setIsSending(true);
    setMessages((prev) => [...prev, { role: "user", content: text }]);

    try {
      const reply = await sendChat(backend.id, {
        threadId: tid,
        message: text,
        userId: backend.requiresUser ? uid : undefined,
      });
      setMessages((prev) => [...prev, { role: "assistant", content: reply }]);
      if (backend.hasMemories) void refreshMemories();
    } catch (err) {
      setError(toErrorText(err));
    } finally {
      busyRef.current = false;
      setIsSending(false);
    }
  }, [input, userId, threadId, backend, refreshMemories]);

  const handleClearThread = useCallback(async () => {
    const uid = userId.trim();
    const tid = threadId.trim();
    if (!tid) return;
    if (backend.requiresUser && !uid) {
      setError("Please enter a user ID to use this engine.");
      return;
    }
    if (
      !window.confirm(
        `Clear the conversation "${tid}"?\nThis removes its saved messages.`,
      )
    ) {
      return;
    }

    historySeq.current += 1;
    setError(null);
    try {
      await clearHistory(backend.id, {
        threadId: tid,
        userId: backend.requiresUser ? uid : undefined,
      });
      setMessages([]);
    } catch (err) {
      setError(toErrorText(err));
    }
  }, [backend, threadId, userId]);

  const handleDeleteMemory = useCallback(
    async (id: string) => {
      const uid = userId.trim();
      if (!backend.hasMemories || !uid) return;

      setDeletingMemoryId(id);
      setError(null);
      try {
        await deleteMemory(backend.id, { id, userId: uid });
        setMemories((prev) => prev.filter((memory) => memory.id !== id));
      } catch (err) {
        setError(toErrorText(err));
      } finally {
        setDeletingMemoryId(null);
      }
    },
    [backend, userId],
  );

  return (
    <div className="relative flex min-h-dvh flex-col overflow-x-hidden lg:h-dvh lg:overflow-hidden">
      {/* Ambient background */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10 bg-[radial-gradient(80rem_50rem_at_120%_-20%,rgba(99,102,241,0.16),transparent_60%),radial-gradient(60rem_40rem_at_-10%_0%,rgba(16,185,129,0.10),transparent_55%),radial-gradient(70rem_50rem_at_50%_120%,rgba(139,92,246,0.10),transparent_60%)]"
      />

      <header className="sticky top-0 z-20 shrink-0 border-b border-white/5 bg-[#060911]/70 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-[1800px] items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-lg shadow-indigo-900/40">
              <SparklesIcon className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-sm font-semibold tracking-tight text-white">
                Agent Memory
              </h1>
              <p className="text-[11px] text-slate-400">
                Short-term · Long-term · Vector
              </p>
            </div>
          </div>

          <div
            className={`hidden items-center gap-1.5 rounded-full px-2.5 py-1 text-xs ring-1 sm:flex ${backend.tint} ${backend.text} ${backend.ring}`}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-current" />
            {backend.name} engine
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-[1800px] flex-1 flex-col gap-4 px-3 pb-6 pt-4 sm:px-5 lg:min-h-0 lg:flex-row lg:gap-5 lg:overflow-hidden lg:px-6 lg:pb-5">
        <ConfigPanel
          backend={backend}
          onSelectBackend={handleSelectBackend}
          userId={userId}
          onUserIdChange={setUserId}
          threadId={threadId}
          onThreadIdChange={setThreadId}
          onNewThread={handleNewThread}
          onReload={handleReload}
          isReloading={isLoadingSession}
          className="scrollbar-thin order-2 lg:order-1 lg:w-[260px] lg:shrink-0 lg:overflow-y-auto lg:pr-1 xl:w-[300px]"
        />

        <ChatPanel
          backend={backend}
          threadId={threadId}
          userId={userId}
          messages={messages}
          input={input}
          onInputChange={setInput}
          onSend={handleSend}
          onClearThread={handleClearThread}
          onReload={handleReload}
          isLoading={isLoadingSession}
          isSending={isSending}
          error={error}
          onDismissError={() => setError(null)}
          canSend={canSend}
          sessionReady={sessionReady}
          className="order-1 h-[72dvh] lg:order-2 lg:h-auto lg:min-h-0 lg:flex-1 lg:min-w-0"
        />

        <MemoryPanel
          backend={backend}
          userId={userId}
          memories={memories}
          isLoading={isLoadingMemories}
          onRefresh={() => void refreshMemories()}
          onDelete={(id) => void handleDeleteMemory(id)}
          deletingId={deletingMemoryId}
          className="order-3 max-h-[70dvh] lg:max-h-none lg:w-[280px] lg:shrink-0 lg:min-h-0 xl:w-[340px]"
        />
      </main>
    </div>
  );
}
