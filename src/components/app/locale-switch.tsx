import { Languages } from "lucide-react";
import { Button } from "@/components/ui/button";
import { setLocale } from "@/lib/actions/locale";
import { translator, type Locale } from "@/lib/i18n/dictionaries";

/** Switches between English and Bahasa Melayu (cookie; server-rendered). */
export function LocaleSwitch({ locale }: { locale: Locale }) {
  const t = translator(locale);
  const other: Locale = locale === "en" ? "ms" : "en";
  return (
    <form action={setLocale}>
      <input type="hidden" name="locale" value={other} />
      <Button type="submit" variant="ghost" size="sm" lang={other} aria-label={`${t("lang.switch")} — ${other === "ms" ? "tukar bahasa" : "change language"}`}>
        <Languages aria-hidden /> <span className="text-xs">{t("lang.switch")}</span>
      </Button>
    </form>
  );
}
