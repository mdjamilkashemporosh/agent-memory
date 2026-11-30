"use client";

import { useEffect, useRef } from "react";
import type { ChatMessage } from "@/lib/api";
import type { MemoryEngine } from "@/lib/backends";
import { cn } from "@/lib/cn";
import {
  AlertIcon,
  HashIcon,
  RefreshIcon,
  SendIcon,
  SparklesIcon,
  Spinner,
  TrashIcon,
  UserIcon,
  XIcon,
} from "./icons";

type ChatPanelProps = {
  backend: MemoryEngine;
  threadId: string;
  userId: string;
  messages: ChatMessage[];
  input: string;
  onInputChange: (value: string) => void;
  onSend: () => void;
  onClearThread: () => void;
  onReload: () => void;
  isLoading: boolean;
  isSending: boolean;
  error: string | null;
  onDismissError: () => void;
  canSend: boolean;
  sessionReady: boolean;
  className?: string;
};

const SUGGESTIONS_WITH_MEMORY = [
  "Remember that I'm vegetarian and live in Pabna.",
  "Suggest a dinner idea for me.",
  "What do you know about me?",
];

const SUGGESTIONS_WITHOUT_MEMORY = [
  "Tell me a bit about yourself.",
  "What's the weather in Tokyo?",
  "What did I just ask you?",
];

function MessageBubble({
  message,
  backend,
}: {
  message: ChatMessage;
  backend: MemoryEngine;
}) {
  const isUser = message.role === "user";
  return (
    <div
      className={cn(
        "flex items-end gap-2.5",
        isUser ? "flex-row-reverse" : "flex-row",
      )}
    >
      <div
        className={cn(
          "grid h-8 w-8 shrink-0 place-items-center rounded-xl text-white shadow-sm",
          isUser
            ? "bg-white/10 text-slate-200"
            : `bg-gradient-to-br ${backend.gradient}`,
        )}
      >
        {isUser ? (
          <UserIcon className="h-4 w-4" />
        ) : (
          <SparklesIcon className="h-4 w-4" />
        )}
      </div>
      <div
        className={cn(
          "max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-4 py-2.5 text-sm leading-relaxed sm:max-w-[75%]",
          isUser
            ? "rounded-br-md bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-lg shadow-black/20"
            : "rounded-bl-md bg-white/[0.04] text-slate-100 ring-1 ring-white/5",
        )}
      >
        {message.content}
      </div>
    </div>
  );
}

function TypingBubble({ backend }: { backend: MemoryEngine }) {
  return (
    <div className="flex items-end gap-2.5">
      <div
        className={cn(
          "grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-gradient-to-br text-white",
          backend.gradient,
        )}
      >
        <SparklesIcon className="h-4 w-4" />
      </div>
      <div className="flex items-center gap-1.5 rounded-2xl rounded-bl-md bg-white/[0.04] px-4 py-3.5 ring-1 ring-white/5">
        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400 [animation-delay:-0.3s]" />
        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400 [animation-delay:-0.15s]" />
        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400" />
      </div>
    </div>
  );
}

function HistorySkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-hidden="true">
      {[0, 1, 2].map((row) => (
        <div
          key={row}
          className={cn(
            "flex items-end gap-2.5",
            row % 2 === 1 ? "flex-row-reverse" : "flex-row",
          )}
        >
          <div className="h-8 w-8 shrink-0 animate-pulse rounded-xl bg-white/5" />
          <div
            className={cn(
              "h-11 animate-pulse rounded-2xl bg-white/[0.04]",
              row === 0 ? "w-2/3" : row === 1 ? "w-1/2" : "w-3/5",
            )}
          />
        </div>
      ))}
    </div>
  );
}

export function ChatPanel({
  backend,
  threadId,
  userId,
  messages,
  input,
  onInputChange,
  onSend,
  onClearThread,
  onReload,
  isLoading,
  isSending,
  error,
  onDismissError,
  canSend,
  sessionReady,
  className,
}: ChatPanelProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const element = scrollRef.current;
    if (element) {
      element.scrollTo({ top: element.scrollHeight, behavior: "smooth" });
    }
  }, [messages, isSending]);

  useEffect(() => {
    const element = textareaRef.current;
    if (!element) return;
    element.style.height = "auto";
    element.style.height = `${Math.min(element.scrollHeight, 160)}px`;
  }, [input]);

  const suggestions = backend.hasMemories
    ? SUGGESTIONS_WITH_MEMORY
    : SUGGESTIONS_WITHOUT_MEMORY;

  const emptyState = messages.length === 0 && !isLoading;

  return (
    <section
      className={cn(
        "flex flex-col overflow-hidden rounded-2xl border border-white/5 bg-white/[0.02] shadow-2xl shadow-black/40",
        className,
      )}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-3 border-b border-white/5 px-4 py-3 sm:px-5">
        <div className="flex min-w-0 items-center gap-3">
          <div
            className={cn(
              "grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br text-white shadow-md shadow-black/20",
              backend.gradient,
            )}
          >
            <SparklesIcon className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="truncate text-sm font-semibold text-white">
                {backend.name}
              </span>
              <span
                className={cn(
                  "hidden rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide sm:inline",
                  backend.tint,
                  backend.text,
                )}
              >
                {backend.tagline}
              </span>
            </div>
            <div className="flex min-w-0 items-center gap-1.5 text-xs text-slate-400">
              <HashIcon className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{threadId || "no thread"}</span>
              {backend.requiresUser && (
                <>
                  <span className="text-slate-600">·</span>
                  <UserIcon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{userId || "no user"}</span>
                </>
              )}
            </div>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={onReload}
            title="Reload history"
            className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 transition hover:bg-white/[0.06] hover:text-slate-100"
          >
            <RefreshIcon
              className={cn("h-4 w-4", isLoading && "animate-spin")}
            />
          </button>
          <button
            type="button"
            onClick={onClearThread}
            title="Clear conversation"
            className="grid h-8 w-8 place-items-center rounded-lg text-slate-400 transition hover:bg-rose-500/10 hover:text-rose-300"
          >
            <TrashIcon className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Error */}
      {error && (
        <div className="mx-4 mt-3 flex items-start gap-2.5 rounded-xl border border-rose-500/25 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-200">
          <AlertIcon className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="flex-1 leading-snug">{error}</span>
          <button
            type="button"
            onClick={onDismissError}
            className="shrink-0 rounded p-0.5 text-rose-300/70 transition hover:text-rose-100"
            aria-label="Dismiss error"
          >
            <XIcon className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Messages */}
      <div
        ref={scrollRef}
        className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-5"
      >
        {isLoading && messages.length === 0 ? (
          <HistorySkeleton />
        ) : emptyState ? (
          <div className="flex h-full flex-col items-center justify-center px-2 text-center">
            <div
              className={cn(
                "grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br text-white shadow-lg shadow-black/30",
                backend.gradient,
              )}
            >
              <SparklesIcon className="h-7 w-7" />
            </div>
            <h2 className="mt-5 text-lg font-semibold text-white">
              Start a conversation
            </h2>
            <p className="mt-2 max-w-sm text-sm leading-relaxed text-slate-400">
              {backend.description} Messages are scoped to{" "}
              <span className="font-medium text-slate-200">
                {threadId || "this thread"}
              </span>
              .
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-2">
              {suggestions.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => {
                    onInputChange(suggestion);
                    textareaRef.current?.focus();
                  }}
                  className="rounded-full border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs text-slate-300 transition hover:border-white/20 hover:bg-white/[0.06] hover:text-white"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {messages.map((message, index) => (
              <MessageBubble
                key={`${message.role}-${index}`}
                message={message}
                backend={backend}
              />
            ))}
            {isSending && <TypingBubble backend={backend} />}
          </div>
        )}
      </div>

      {/* Composer */}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onSend();
        }}
        className="border-t border-white/5 bg-black/20 p-3 sm:p-4"
      >
        {!sessionReady && (
          <p className="mb-2 px-1 text-[11px] text-amber-300/80">
            {backend.requiresUser && !userId.trim()
              ? "Add a user ID to start chatting with this engine."
              : "Add a thread ID to start chatting."}
          </p>
        )}
        <div className="flex items-end gap-2 rounded-2xl border border-white/10 bg-white/[0.03] p-2 transition focus-within:border-indigo-400/50 focus-within:ring-2 focus-within:ring-indigo-400/15">
          <textarea
            ref={textareaRef}
            value={input}
            onChange={(event) => onInputChange(event.target.value)}
            onKeyDown={(event) => {
              if (
                event.key === "Enter" &&
                !event.shiftKey &&
                !event.nativeEvent.isComposing
              ) {
                event.preventDefault();
                onSend();
              }
            }}
            rows={1}
            aria-label="Message"
            placeholder={
              sessionReady
                ? "Send a message…"
                : "Set up a session to start chatting"
            }
            className="max-h-40 min-h-[44px] flex-1 resize-none bg-transparent px-2.5 py-2.5 text-sm leading-relaxed text-slate-100 placeholder:text-slate-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={!canSend}
            aria-label="Send message"
            className={cn(
              "grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br text-white shadow-lg shadow-black/30 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:brightness-100",
              backend.gradient,
            )}
          >
            {isSending ? (
              <Spinner className="h-4 w-4" />
            ) : (
              <SendIcon className="h-4 w-4" />
            )}
          </button>
        </div>
        <p className="mt-2 px-1 text-[11px] text-slate-600">
          <kbd className="rounded bg-white/5 px-1 py-0.5 font-sans text-[10px] text-slate-400">
            Enter
          </kbd>{" "}
          to send ·{" "}
          <kbd className="rounded bg-white/5 px-1 py-0.5 font-sans text-[10px] text-slate-400">
            Shift
          </kbd>{" "}
          +{" "}
          <kbd className="rounded bg-white/5 px-1 py-0.5 font-sans text-[10px] text-slate-400">
            Enter
          </kbd>{" "}
          for a new line
        </p>
      </form>
    </section>
  );
}
