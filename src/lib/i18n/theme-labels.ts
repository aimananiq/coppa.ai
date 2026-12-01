import type { ThemeLabels } from "@/components/app/theme";
import type { MessageKey } from "./dictionaries";

export function themeLabels(t: (k: MessageKey) => string): ThemeLabels {
  return { label: t("theme.label"), system: t("theme.system"), light: t("theme.light"), dark: t("theme.dark") };
}
