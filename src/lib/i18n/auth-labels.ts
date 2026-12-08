import type { AuthLabels } from "@/components/auth/auth-form";
import type { MessageKey } from "./dictionaries";

export function authLabels(t: (k: MessageKey) => string): AuthLabels {
  return {
    fullName: t("auth.fullName"),
    email: t("auth.email"),
    password: t("auth.password"),
    wait: t("auth.wait"),
    signInButton: t("auth.signInButton"),
    createButton: t("auth.createButton"),
    newHere: t("auth.newHere"),
    createLink: t("auth.createLink"),
    haveAccount: t("auth.haveAccount"),
    signInLink: t("auth.signInLink"),
    googleButton: t("auth.googleButton"),
    orContinue: t("auth.orContinue"),
    phone: t("auth.phone"),
  };
}
