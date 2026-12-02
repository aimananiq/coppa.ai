import type { Metadata } from "next";
import { DeleteAccount } from "@/components/settings/delete-account";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DELETE_CONFIRMATION } from "@/lib/account-constants";
import { buttonVariants } from "@/components/ui/button";

export const metadata: Metadata = { title: "Your data" };

export default function PrivacyPage() {
  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader>
          <CardTitle>Download your data</CardTitle>
          <CardDescription>
            A JSON file with your profile, memberships, your agent conversations, documents and versions you authored, your review
            actions and your audit trail.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <a href="/api/account/export" className={buttonVariants({ variant: "outline" })}>Download my data</a>
        </CardContent>
      </Card>
      <Card className="border-destructive/40">
        <CardHeader>
          <CardTitle>Delete your account</CardTitle>
          <CardDescription>
            Permanently deletes your login, profile, memberships and private agent conversations. Documents, reviews and other
            records you contributed stay with your institution and show you as “Former member”. If you are the only owner of an
            institution, make another member an owner first.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <DeleteAccount confirmation={DELETE_CONFIRMATION} />
        </CardContent>
      </Card>
    </div>
  );
}
