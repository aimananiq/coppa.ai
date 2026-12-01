import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { isLocale, translator, LOCALE_COOKIE, type Locale } from "./dictionaries";

export const getLocale = cache(async (): Promise<Locale> => {
  const v = (await cookies()).get(LOCALE_COOKIE)?.value;
  return isLocale(v) ? v : "en";
});

export async function getT() {
  return translator(await getLocale());
}
