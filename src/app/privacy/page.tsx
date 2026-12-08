import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Privacy Policy",
};

export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
        <nav className="mb-10 text-sm text-muted-foreground">
          <Link href="/" className="hover:text-foreground underline-offset-4 hover:underline">
            coursefile.ai
          </Link>
          {" / "}
          <span>Privacy Policy</span>
        </nav>

        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Privacy Policy</h1>
        <p className="mt-3 text-muted-foreground">Last updated: 1 December 2025</p>

        <div className="mt-10 space-y-10 text-sm leading-7 text-foreground/90">
          <section>
            <h2 className="mb-3 text-lg font-semibold text-foreground">1. Introduction</h2>
            <p>
              coursefile.ai ("we", "us", or "our") is operated by Coursefile Sdn Bhd and provides an
              AI-powered academic coursefile generation platform. This Privacy Policy explains how we
              collect, use, store, and protect your personal data in compliance with the{" "}
              <strong>Personal Data Protection Act 2010 (PDPA)</strong> of Malaysia and applicable
              international data protection principles.
            </p>
            <p className="mt-3">
              By using our services, you consent to the practices described in this policy. If you do
              not agree, please discontinue use of the platform.
            </p>
          </section>

          <section>
            <h2 className="mb-3 text-lg font-semibold text-foreground">2. Data We Collect</h2>
            <p>We collect the following categories of personal and institutional data:</p>
            <ul className="mt-3 ml-5 list-disc space-y-2">
              <li>
                <strong>Account information:</strong> your full name, email address, and optionally
                your phone number.
              </li>
              <li>
                <strong>Institutional information:</strong> the name of your university, college, or
                educational institution.
              </li>
              <li>
                <strong>Uploaded documents:</strong> Table 4 files, supporting Word, Excel, and PDF
                documents you upload into the platform for processing.
              </li>
              <li>
                <strong>Generated files:</strong> coursefiles and PDF documents produced by the
                platform on your behalf.
              </li>
              <li>
                <strong>Usage data:</strong> feature interactions, page views, session duration, and
                error logs used to improve the service.
              </li>
              <li>
                <strong>WhatsApp conversation history:</strong> if you connect a WhatsApp number via
                our WAHA integration, messages exchanged with the platform assistant are stored to
                provide continuity of service.
              </li>
              <li>
                <strong>Google Drive access tokens:</strong> if you authorise Google Drive
                integration, we store an OAuth token scoped exclusively to{" "}
                <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs">
                  drive.file
                </code>{" "}
                — we can only read or write files that our application creates. We cannot access
                your existing Drive files.
              </li>
            </ul>
          </section>

          <section>
            <h2 className="mb-3 text-lg font-semibold text-foreground">3. How We Use Your Data</h2>
            <ul className="ml-5 list-disc space-y-2">
              <li>To create and manage your account and authenticate your sessions.</li>
              <li>To process uploaded documents and generate academic coursefiles.</li>
              <li>To deliver generated files to your Google Drive when you enable that integration.</li>
              <li>To provide the WhatsApp-based assistant experience.</li>
              <li>To send transactional emails (account confirmation, password reset, billing receipts).</li>
              <li>To monitor platform health, debug errors, and improve our service.</li>
              <li>To enforce our Terms of Service and prevent abuse.</li>
            </ul>
          </section>

          <section>
            <h2 className="mb-3 text-lg font-semibold text-foreground">4. AI Processing and Third-Party Providers</h2>
            <p>
              To generate academic documents, we send the content of your uploaded files and
              structured prompts to AI language model providers. Currently we use{" "}
              <strong>DeepSeek</strong> via <strong>OpenRouter</strong>. Document content — including
              text extracted from your Table 4 and supporting files — is transmitted to these
              providers solely for the purpose of generating your coursefile.
            </p>
            <p className="mt-3">
              We do not sell your data to these providers or permit them to use your content to train
              their models beyond what their own published data-processing terms allow. You should
              review OpenRouter&apos;s and DeepSeek&apos;s privacy policies if you have concerns
              about content processed by those services.
            </p>
            <p className="mt-3">
              If you supply your own API key (BYOK), your requests travel directly under your key
              and are subject to that provider&apos;s terms.
            </p>
          </section>

          <section>
            <h2 className="mb-3 text-lg font-semibold text-foreground">5. Data Sharing</h2>
            <p>
              We do <strong>not</strong> sell, rent, or trade your personal data. We share data only
              with:
            </p>
            <ul className="mt-3 ml-5 list-disc space-y-2">
              <li>
                <strong>AI providers</strong> (OpenRouter, DeepSeek) for document generation as
                described above.
              </li>
              <li>
                <strong>Infrastructure providers</strong> (Supabase for database and file storage,
                cloud hosting) under data processing agreements that prohibit independent use of
                your data.
              </li>
              <li>
                <strong>Payment processors</strong> for billing, who handle payment card data under
                PCI-DSS standards — we do not store card numbers.
              </li>
              <li>
                <strong>Law enforcement or regulators</strong> where we are legally required to
                disclose, in which case we will notify you unless prohibited by law.
              </li>
            </ul>
          </section>

          <section>
            <h2 className="mb-3 text-lg font-semibold text-foreground">6. Data Retention</h2>
            <p>
              We retain your personal data, uploaded documents, and generated files for as long as
              your account is active. When you delete your account, we permanently erase your
              personal information and files within 30 days, except where retention is required by
              applicable law (e.g., billing records for tax purposes, which are kept for 7 years as
              required under Malaysian tax law).
            </p>
            <p className="mt-3">
              You may request deletion of specific files or conversation history at any time through
              the platform settings without deleting your account.
            </p>
          </section>

          <section>
            <h2 className="mb-3 text-lg font-semibold text-foreground">7. Security</h2>
            <p>
              We implement industry-standard technical and organisational measures including
              encryption in transit (TLS), encryption at rest, row-level security in our database,
              and access controls limiting staff access to personal data. No system is completely
              secure; in the event of a data breach we will notify affected users and the relevant
              Malaysian authority as required under the PDPA.
            </p>
          </section>

          <section>
            <h2 className="mb-3 text-lg font-semibold text-foreground">8. Your Rights Under the PDPA</h2>
            <p>Under Malaysia&apos;s Personal Data Protection Act 2010, you have the right to:</p>
            <ul className="mt-3 ml-5 list-disc space-y-2">
              <li>Access the personal data we hold about you.</li>
              <li>Correct inaccurate or incomplete personal data.</li>
              <li>Withdraw consent for processing (this may limit or terminate your access to the service).</li>
              <li>Request deletion of your data subject to legal retention requirements.</li>
              <li>Lodge a complaint with the Department of Personal Data Protection Malaysia.</li>
            </ul>
            <p className="mt-3">
              To exercise any of these rights, email us at{" "}
              <a href="mailto:admin@coursefile.ai" className="text-primary underline-offset-4 hover:underline">
                admin@coursefile.ai
              </a>
              . We will respond within 21 days.
            </p>
          </section>

          <section>
            <h2 className="mb-3 text-lg font-semibold text-foreground">9. Cookies and Tracking</h2>
            <p>
              We use strictly necessary cookies for authentication sessions. We do not use
              advertising cookies or sell data to advertising networks. If we add analytics in the
              future, we will update this policy and provide an opt-out mechanism.
            </p>
          </section>

          <section>
            <h2 className="mb-3 text-lg font-semibold text-foreground">10. Children</h2>
            <p>
              Our service is intended for use by academic staff and students aged 18 and above. We
              do not knowingly collect data from anyone under 18. If you believe a minor has
              registered, please contact us and we will delete the account promptly.
            </p>
          </section>

          <section>
            <h2 className="mb-3 text-lg font-semibold text-foreground">11. Changes to This Policy</h2>
            <p>
              We may update this policy to reflect changes in our practices or applicable law. We
              will notify registered users by email at least 14 days before material changes take
              effect. Continued use after the effective date constitutes acceptance.
            </p>
          </section>

          <section>
            <h2 className="mb-3 text-lg font-semibold text-foreground">12. Contact Us</h2>
            <p>
              For privacy enquiries, data access requests, or complaints, contact our data
              protection team at:
            </p>
            <address className="mt-3 not-italic text-muted-foreground">
              <p>Coursefile Sdn Bhd</p>
              <p>Malaysia</p>
              <p>
                Email:{" "}
                <a href="mailto:admin@coursefile.ai" className="text-primary underline-offset-4 hover:underline">
                  admin@coursefile.ai
                </a>
              </p>
            </address>
          </section>
        </div>

        <div className="mt-16 border-t pt-8 text-center text-sm text-muted-foreground">
          <Link href="/" className="hover:text-foreground underline-offset-4 hover:underline">
            Back to coursefile.ai
          </Link>
          {" · "}
          <Link href="/terms" className="hover:text-foreground underline-offset-4 hover:underline">
            Terms of Service
          </Link>
        </div>
      </div>
    </div>
  );
}
