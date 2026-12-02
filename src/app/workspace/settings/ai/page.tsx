import type { Metadata } from "next";
import { KeyRound } from "lucide-react";
import { ActionForm } from "@/components/app/action-form";
import { ModelOptions } from "@/components/ai/model-options";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { refreshAiModels, removeAiKey, saveAiKey, saveAiPreferences } from "@/lib/actions/ai-settings";
import { loadAiConfig } from "@/lib/ai/config.server";
import { toModelChoices } from "@/lib/ai/model-choices";
import { EFFORT_LEVELS } from "@/lib/ai/models";
import { PROVIDER_IDS, PROVIDERS } from "@/lib/ai/providers";
import { requireMembership } from "@/lib/auth/dal";
import { can } from "@/lib/rbac/roles";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "AI settings" };
const selectClass = "h-8 w-full rounded-lg border bg-background px-2 text-sm";

export default async function AiSettingsPage() {
  const membership = await requireMembership();
  const manage = can(membership.role, "institution.manage");
  const supabase = await createClient();
  const config = await loadAiConfig(supabase, membership.institutionId);
  const encryptionReady = Boolean(process.env.COPPA_ENCRYPTION_KEY);
  const connectedCount = config.connections.filter((c) => c.apiKey).length;

  return (
    <div className="grid gap-6">
      {config.connections.some((c) => c.problem) && (
        <Alert>
          <AlertTitle>An API key needs attention</AlertTitle>
          <AlertDescription>
            {config.connections
              .filter((c) => c.problem)
              .map((c) => `${PROVIDERS[c.provider].label}: ${c.problem}`)
              .join(" ")}
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <KeyRound className="size-4" aria-hidden /> AI providers
          </CardTitle>
          <CardDescription>
            Connect one or more providers. Every chat model each key can use appears in the Model menu of every chat and of
            Draft with AI. Keys are checked with the provider, encrypted before storage and never shown again — only the
            last four characters. Usage is billed to each provider account.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3">
          <p className="text-sm" data-testid="ai-connected-count">
            {connectedCount === 0 ? "No provider connected — agents are unavailable." : `${connectedCount} provider(s) connected · ${config.models.length} models available.`}
          </p>
          {manage && !encryptionReady && (
            <p role="alert" className="text-sm text-destructive">
              The server encryption key (COPPA_ENCRYPTION_KEY) is missing. Run <code>pnpm setup:local</code> and restart.
            </p>
          )}
          <ul className="grid gap-3">
            {PROVIDER_IDS.map((id) => {
              const def = PROVIDERS[id];
              const conn = config.connections.find((c) => c.provider === id);
              const stored = conn?.source === "institution";
              return (
                <li key={id} className="rounded-xl border p-4" aria-label={def.label}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{def.label}</span>
                    <span className="text-sm text-muted-foreground" data-testid={`ai-status-${id}`}>
                      {stored && conn?.apiKey && (
                        <>
                          Connected <Badge>•••• {conn.keyLast4}</Badge> · {conn.models.length} models
                        </>
                      )}
                      {stored && !conn?.apiKey && <>Key cannot be decrypted — enter it again</>}
                      {conn?.source === "environment" && <>Using the server&apos;s key (ANTHROPIC_API_KEY) · {conn.models.length} models</>}
                      {!conn && <>Not connected</>}
                    </span>
                  </div>
                  {manage ? (
                    <div className="mt-3 grid gap-2">
                      <ActionForm
                        action={saveAiKey}
                        submitLabel={stored ? "Replace key" : "Save key & load models"}
                        pendingLabel={`Checking with ${def.label}…`}
                        ariaLabel={`${def.label} API key`}
                        size="sm"
                      >
                        <input type="hidden" name="provider" value={id} />
                        <div className="grid gap-1.5">
                          <Label htmlFor={`ai-key-${id}`}>{def.label} API key</Label>
                          <Input
                            id={`ai-key-${id}`}
                            name="apiKey"
                            type="password"
                            autoComplete="off"
                            spellCheck={false}
                            placeholder={def.keyPlaceholder}
                            required
                          />
                          <p className="text-xs text-muted-foreground">Create one at {def.consoleUrl}.</p>
                        </div>
                      </ActionForm>
                      {stored && (
                        <div className="flex flex-wrap gap-2">
                          {conn?.apiKey && (
                            <ActionForm action={refreshAiModels} submitLabel="Refresh model list" variant="outline" size="sm" pendingLabel="Loading…" ariaLabel={`Refresh ${def.label} models`}>
                              <input type="hidden" name="provider" value={id} />
                            </ActionForm>
                          )}
                          <ActionForm
                            action={removeAiKey}
                            submitLabel="Remove key"
                            variant="ghost"
                            size="sm"
                            confirmMessage={`${def.label} models will disappear from every chat.`}
                            ariaLabel={`Remove ${def.label} key`}
                          >
                            <input type="hidden" name="provider" value={id} />
                          </ActionForm>
                        </div>
                      )}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
          {!manage && <p className="text-sm text-muted-foreground">Only owners and administrators can change API keys.</p>}
        </CardContent>
      </Card>

      {config.models.length > 0 && manage && (
        <Card>
          <CardHeader>
            <CardTitle>Defaults</CardTitle>
            <CardDescription>Used for new conversations and drafts. A different model can be chosen in each chat.</CardDescription>
          </CardHeader>
          <CardContent>
            <ActionForm action={saveAiPreferences} submitLabel="Save defaults" resetOnSuccess={false} ariaLabel="AI defaults">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="grid gap-1.5">
                  <Label htmlFor="ai-default-model">Default model</Label>
                  <select id="ai-default-model" name="defaultModel" defaultValue={config.defaultModel ?? undefined} className={selectClass}>
                    <ModelOptions models={toModelChoices(config.models)} />
                  </select>
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="ai-effort">Effort (Claude models that support it)</Label>
                  <select id="ai-effort" name="effort" defaultValue={config.effort ?? "medium"} className={selectClass}>
                    {EFFORT_LEVELS.map((e) => (
                      <option key={e} value={e}>
                        {e}
                      </option>
                    ))}
                  </select>
                </div>
                <label className="flex items-start gap-2 text-sm sm:col-span-2">
                  <input type="checkbox" name="memberModelChoice" defaultChecked={config.memberModelChoice} className="mt-1" />
                  <span>
                    Members can choose any model in each chat
                    <span className="block text-xs text-muted-foreground">
                      Turn off to control cost: lecturers and other members then use the institution default; owners and admins can still choose.
                    </span>
                  </span>
                </label>
              </div>
            </ActionForm>
          </CardContent>
        </Card>
      )}

      <section aria-labelledby="models-heading" className="grid gap-2">
        <h2 id="models-heading" className="font-semibold">
          Available models <span className="text-sm font-normal text-muted-foreground">({config.models.length})</span>
        </h2>
        {config.models.length === 0 ? (
          <p className="text-sm text-muted-foreground">Models appear here, straight from each provider, once a key is saved.</p>
        ) : (
          <div className="overflow-x-auto rounded-2xl border bg-card">
            <table className="w-full text-sm">
              <caption className="sr-only">Models available with the connected keys</caption>
              <thead className="border-b bg-muted/50 text-left text-muted-foreground">
                <tr>
                  <th className="px-4 py-2 font-medium">Provider</th>
                  <th className="px-4 py-2 font-medium">Model</th>
                  <th className="px-4 py-2 font-medium">ID</th>
                  <th className="px-4 py-2 font-medium">Max output</th>
                  <th className="px-4 py-2 font-medium">Effort levels</th>
                  <th className="px-4 py-2 font-medium">AI drafting</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {config.models.map((m) => (
                  <tr key={m.key}>
                    <td className="px-4 py-2 text-xs text-muted-foreground">{PROVIDERS[m.provider].label}</td>
                    <td className="px-4 py-2 font-medium">
                      {m.displayName}
                      {m.key === config.defaultModel && <Badge className="ml-2">default</Badge>}
                      {m.lifecycle === "deprecated" && (
                        <Badge variant="outline" className="ml-2">
                          deprecated
                        </Badge>
                      )}
                    </td>
                    <td className="px-4 py-2">
                      <code className="text-xs">{m.id}</code>
                    </td>
                    <td className="px-4 py-2 tabular-nums">{m.maxTokens ? m.maxTokens.toLocaleString("en-GB") : "—"}</td>
                    <td className="px-4 py-2 text-xs">{m.effortLevels.length ? m.effortLevels.join(", ") : "—"}</td>
                    <td className="px-4 py-2 text-xs">{m.structuredOutputs ? "Yes" : "No"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
