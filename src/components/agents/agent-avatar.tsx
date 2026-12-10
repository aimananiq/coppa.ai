import { cn } from "@/lib/utils";
import type { AgentDefinition } from "@/lib/agents/registry";
import { Icon } from "@/components/m3/icon";

export function AgentAvatar({ agent, size = "md" }: { agent: AgentDefinition; size?: "sm" | "md" | "lg" }) {
  const isJarvis = agent.id === "jarvis";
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
      {isJarvis ? (
        <Icon
          name="auto_awesome"
          size={size === "lg" ? 24 : 18}
          className="text-white"
        />
      ) : (
        agent.codename.slice(0, 2)
      )}
    </span>
  );
}
