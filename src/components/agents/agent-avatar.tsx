import { cn } from "@/lib/utils";
import type { AgentDefinition } from "@/lib/agents/registry";

export function AgentAvatar({ agent, size = "md" }: { agent: AgentDefinition; size?: "sm" | "md" | "lg" }) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex shrink-0 items-center justify-center rounded-xl font-semibold text-white shadow-sm",
        agent.accent,
        size === "sm" && "size-7 text-[10px]",
        size === "md" && "size-10 text-xs",
        size === "lg" && "size-14 text-sm",
      )}
    >
      {agent.codename.slice(0, 2)}
    </span>
  );
}
