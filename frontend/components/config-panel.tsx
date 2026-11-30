import type { ReactNode } from "react";
import { BACKENDS } from "@/lib/backends";
import type { BackendId, MemoryEngine } from "@/lib/backends";
import { cn } from "@/lib/cn";
import {
  BackendGlyph,
  HashIcon,
  PlusIcon,
  RefreshIcon,
  UserIcon,
} from "./icons";

type ConfigPanelProps = {
  backend: MemoryEngine;
  onSelectBackend: (id: BackendId) => void;
  userId: string;
  onUserIdChange: (value: string) => void;
  threadId: string;
  onThreadIdChange: (value: string) => void;
  onNewThread: () => void;
  onReload: () => void;
  isReloading: boolean;
  className?: string;
};

const METHOD_STYLES: Record<string, string> = {
  GET: "bg-sky-400/10 text-sky-300",
  POST: "bg-emerald-400/10 text-emerald-300",
  DELETE: "bg-rose-400/10 text-rose-300",
};

function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">
      {children}
    </h2>
  );
}

const inputClasses =
  "w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-600 transition focus:border-indigo-400/60 focus:outline-none focus:ring-2 focus:ring-indigo-400/20 disabled:cursor-not-allowed disabled:opacity-45";

export function ConfigPanel({
  backend,
  onSelectBackend,
  userId,
  onUserIdChange,
  threadId,
  onThreadIdChange,
  onNewThread,
  onReload,
  isReloading,
  className,
}: ConfigPanelProps) {
  return (
    <section className={cn("flex flex-col gap-4", className)}>
      <div className="rounded-2xl border border-white/5 bg-white/[0.02] p-4">
        <SectionLabel>Memory engine</SectionLabel>
        <div className="mt-3 space-y-2">
          {BACKENDS.map((option) => {
            const active = option.id === backend.id;
            return (
              <button
                key={option.id}
                type="button"
                onClick={() => onSelectBackend(option.id)}
                aria-pressed={active}
                className={cn(
                  "w-full rounded-xl border px-3 py-2.5 text-left transition",
                  active
                    ? `border-white/10 bg-white/[0.06] ring-1 ring-inset ${option.ring}`
                    : "border-white/5 bg-white/[0.015] hover:border-white/10 hover:bg-white/[0.04]",
                )}
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className={cn(
                      "grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-gradient-to-br text-white shadow-inner",
                      option.gradient,
                      !active && "opacity-85",
                    )}
                  >
                    <BackendGlyph id={option.id} className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-semibold text-slate-100">
                        {option.name}
                      </span>
                      <span className="shrink-0 font-mono text-[10px] text-slate-500">
                        :{option.port}
                      </span>
                    </div>
                    <p className="truncate text-[11px] text-slate-400">
                      {option.tagline}
                    </p>
                  </div>
                </div>
                {active && (
                  <p className="mt-2 text-[11px] leading-relaxed text-slate-400">
                    {option.description}
                  </p>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="rounded-2xl border border-white/5 bg-white/[0.02] p-4">
        <SectionLabel>Session</SectionLabel>
        <div className="mt-3 space-y-3">
          <label className="block">
            <span className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
              <UserIcon className="h-3.5 w-3.5" /> User ID
            </span>
            <input
              value={userId}
              onChange={(event) => onUserIdChange(event.target.value)}
              disabled={!backend.requiresUser}
              placeholder={backend.requiresUser ? "e.g. bob" : "Not required"}
              spellCheck={false}
              autoComplete="off"
              className={inputClasses}
            />
            <span className="mt-1 block text-[11px] leading-relaxed text-slate-600">
              {backend.requiresUser
                ? "Sent as the x-user-id header. Memories are isolated per user."
                : "The short-term engine ignores user IDs."}
            </span>
          </label>

          <div>
            <span className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
              <HashIcon className="h-3.5 w-3.5" /> Thread ID
            </span>
            <div className="flex gap-2">
              <input
                value={threadId}
                onChange={(event) => onThreadIdChange(event.target.value)}
                placeholder="e.g. main"
                spellCheck={false}
                autoComplete="off"
                className={cn(inputClasses, "min-w-0 flex-1")}
              />
              <button
                type="button"
                onClick={onNewThread}
                title="Start a new thread"
                className="grid shrink-0 place-items-center rounded-lg border border-white/10 bg-white/[0.03] px-2.5 text-slate-300 transition hover:bg-white/[0.08] hover:text-white"
              >
                <PlusIcon className="h-4 w-4" />
              </button>
            </div>
            <span className="mt-1 block text-[11px] text-slate-600">
              Conversations are stored and cleared per thread.
            </span>
          </div>

          <button
            type="button"
            onClick={onReload}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-sm font-medium text-slate-200 transition hover:bg-white/[0.07]"
          >
            <RefreshIcon
              className={cn("h-4 w-4", isReloading && "animate-spin")}
            />
            Reload session
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-white/5 bg-white/[0.02] p-4">
        <SectionLabel>Endpoints in use</SectionLabel>
        <ul className="mt-3 space-y-1.5">
          {backend.endpoints.map((endpoint) => (
            <li
              key={`${endpoint.method} ${endpoint.path}`}
              className="flex items-center gap-2 rounded-md bg-black/25 px-2 py-1.5 font-mono text-[11px]"
            >
              <span
                className={cn(
                  "rounded px-1.5 py-0.5 text-[9px] font-bold",
                  METHOD_STYLES[endpoint.method],
                )}
              >
                {endpoint.method}
              </span>
              <span className="truncate text-slate-400">{endpoint.path}</span>
            </li>
          ))}
        </ul>
        <p className="mt-2.5 text-[11px] leading-relaxed text-slate-600">
          Proxied to{" "}
          <span className="font-mono text-slate-500">
            localhost:{backend.port}
          </span>{" "}
          through Next.js rewrites, so there are no CORS issues.
        </p>
      </div>
    </section>
  );
}
