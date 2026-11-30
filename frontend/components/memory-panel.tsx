import type { ReactNode } from "react";
import type { MemoryItem } from "@/lib/api";
import type { MemoryEngine } from "@/lib/backends";
import { cn } from "@/lib/cn";
import {
  DatabaseIcon,
  RefreshIcon,
  Spinner,
  TrashIcon,
  UserIcon,
} from "./icons";

type MemoryPanelProps = {
  backend: MemoryEngine;
  userId: string;
  memories: MemoryItem[];
  isLoading: boolean;
  onRefresh: () => void;
  onDelete: (id: string) => void;
  deletingId: string | null;
  className?: string;
};

function EmptyState({
  icon,
  title,
  body,
}: {
  icon: ReactNode;
  title: string;
  body: ReactNode;
}) {
  return (
    <div className="px-3 py-10 text-center">
      <div className="mx-auto grid h-11 w-11 place-items-center rounded-xl bg-white/5 text-slate-500">
        {icon}
      </div>
      <p className="mt-3 text-sm font-medium text-slate-300">{title}</p>
      <p className="mt-1 text-xs leading-relaxed text-slate-500">{body}</p>
    </div>
  );
}

export function MemoryPanel({
  backend,
  userId,
  memories,
  isLoading,
  onRefresh,
  onDelete,
  deletingId,
  className,
}: MemoryPanelProps) {
  return (
    <section
      className={cn(
        "flex min-h-0 flex-col overflow-hidden rounded-2xl border border-white/5 bg-white/[0.02] shadow-2xl shadow-black/40",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2 border-b border-white/5 px-4 py-3">
        <div className="flex items-center gap-2">
          <DatabaseIcon className="h-4 w-4 text-slate-400" />
          <h2 className="text-sm font-semibold text-white">Memories</h2>
          {backend.hasMemories && (
            <span className="rounded-full bg-white/5 px-2 py-0.5 text-[10px] font-semibold text-slate-400">
              {memories.length}
            </span>
          )}
        </div>
        {backend.hasMemories && (
          <button
            type="button"
            onClick={onRefresh}
            title="Refresh memories"
            className="grid h-7 w-7 place-items-center rounded-lg text-slate-400 transition hover:bg-white/[0.06] hover:text-slate-100"
          >
            <RefreshIcon
              className={cn("h-4 w-4", isLoading && "animate-spin")}
            />
          </button>
        )}
      </div>

      <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto p-3">
        {!backend.hasMemories ? (
          <EmptyState
            icon={<DatabaseIcon className="h-5 w-5" />}
            title="Conversation-only engine"
            body="The short-term engine stores per-thread messages. Switch to Long-term or Pinecone to persist and inspect facts."
          />
        ) : !userId.trim() ? (
          <EmptyState
            icon={<UserIcon className="h-5 w-5" />}
            title="Add a user ID"
            body="Long-term memories are scoped per user. Enter a user ID to load the facts saved for that person."
          />
        ) : isLoading && memories.length === 0 ? (
          <ul className="space-y-2" aria-hidden="true">
            {[0, 1, 2].map((row) => (
              <li
                key={row}
                className="h-14 animate-pulse rounded-xl bg-white/[0.04]"
              />
            ))}
          </ul>
        ) : memories.length === 0 ? (
          <EmptyState
            icon={<DatabaseIcon className="h-5 w-5" />}
            title="No saved memories yet"
            body={
              <>
                Share a lasting fact like “I&apos;m vegetarian and live in
                Pabna” and it will appear here.
              </>
            }
          />
        ) : (
          <ul className="space-y-2">
            {memories.map((memory) => (
              <li
                key={memory.id}
                className="group rounded-xl border border-white/5 bg-white/[0.03] p-3 transition hover:border-white/10 hover:bg-white/[0.045]"
              >
                <div className="flex items-start gap-2">
                  <p className="flex-1 text-sm leading-relaxed text-slate-200">
                    {memory.text || "(empty memory)"}
                  </p>
                  <button
                    type="button"
                    onClick={() => onDelete(memory.id)}
                    disabled={deletingId === memory.id}
                    aria-label="Delete memory"
                    className="shrink-0 rounded-md p-1.5 text-slate-500 opacity-100 transition hover:bg-rose-500/10 hover:text-rose-300 disabled:opacity-50 sm:opacity-0 sm:group-hover:opacity-100 sm:focus:opacity-100"
                  >
                    {deletingId === memory.id ? (
                      <Spinner className="h-3.5 w-3.5" />
                    ) : (
                      <TrashIcon className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
