/** Model <option>s grouped by provider (shared by the chat and Draft with AI pickers). */
export interface ModelChoice {
  id: string;
  label: string;
  group: string;
}

export function ModelOptions({ models }: { models: ModelChoice[] }) {
  const groups = new Map<string, ModelChoice[]>();
  for (const m of models) groups.set(m.group, [...(groups.get(m.group) ?? []), m]);
  return (
    <>
      {[...groups.entries()].map(([group, items]) => (
        <optgroup key={group} label={group}>
          {items.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label}
            </option>
          ))}
        </optgroup>
      ))}
    </>
  );
}
