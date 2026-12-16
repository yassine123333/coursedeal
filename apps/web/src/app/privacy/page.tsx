import type { Metadata } from "next";

import { Container } from "@/components/ui/container";
import { PRIVACY_NOTICE_VERSION } from "@/lib/validation";

export const metadata: Metadata = {
  title: "Privacy notice",
  description: "What CourseDeal collects, why, and how to ask us to delete it.",
};

export default function PrivacyPage() {
  return (
    <Container className="max-w-2xl py-16">
      <h1 className="text-2xl font-bold text-foreground">Privacy notice</h1>
      <p className="mt-2 text-sm text-muted-foreground">Version {PRIVACY_NOTICE_VERSION}</p>

      <div className="prose prose-sm mt-8 max-w-none text-foreground [&>h2]:mt-8 [&>h2]:text-lg [&>h2]:font-semibold [&>p]:mt-3 [&>ul]:mt-3 [&>ul]:list-disc [&>ul]:pl-6">
        <p>
          CourseDeal (&quot;we&quot;, &quot;us&quot;) helps people find honest course deals. This notice
          explains what personal data we collect through our public forms, why, and what rights you have
          over it.
        </p>

        <h2>What we collect, and why</h2>
        <p>When you submit the course request form, we collect:</p>
        <ul>
          <li>Your email address, to follow up with you about the course you asked for.</li>
          <li>
            Your Facebook profile URL, only if you choose to provide it, as an alternative way to reach
            you.
          </li>
          <li>Any message you write, to understand what you&apos;re asking for.</li>
          <li>The timestamp and version of this notice you consented to, to record your consent.</li>
        </ul>
        <p>When you submit the contact form, we collect your name, email address, and message, to reply to you.</p>
        <p>
          When you submit the instructor course form, we collect your email address and the course and
          pricing details you provide, to review your submission before anything is published.
        </p>
        <p>
          We never collect this data for advertising or sell it to third parties. It is used solely to
          operate CourseDeal&apos;s request, contact, and course-submission features.
        </p>

        <h2>How prices are verified</h2>
        <p>
          Prices shown on CourseDeal are reported by the sources we list from, or by instructors through
          the course submission form. We label these clearly as &quot;list&quot; or &quot;advertised, not
          verified&quot; prices. A price is only ever labelled &quot;verified&quot; when it has been
          confirmed through an authorized data feed, with a recorded verification date and method. We
          never invent a price or discount, and we never show an expired coupon as active.
        </p>

        <h2>Where courses come from</h2>
        <p>
          We only list courses from sources that have authorized us to do so — an official API, a
          licensed feed, or explicit written permission — or that instructors submit themselves through
          our course submission form and attest they own or represent.
        </p>

        <h2>Data retention and deletion</h2>
        <p>
          We keep request, contact, and submission records for as long as needed to respond to you and
          to maintain an audit trail of why actions were taken on our platform. You can ask us to delete
          your personal data at any time by writing to us through the <a href="/contact">contact form</a>{" "}
          with the email address you used. We will delete or anonymize your data within a reasonable
          time, except where we must keep a minimal record to comply with a legal obligation or to
          prevent abuse of our forms.
        </p>

        <h2>Who can see this data</h2>
        <p>
          Request, contact, and submission records are only visible to CourseDeal administrators, and
          only through an authenticated admin account. They are never exposed through our public pages
          or APIs.
        </p>

        <h2>Changes to this notice</h2>
        <p>
          If we materially change what we collect or how we use it, we will update the version number
          above. Consent you gave under an earlier version remains on record with that version number.
        </p>

        <h2>Contact</h2>
        <p>
          Questions about this notice or your data: use the <a href="/contact">contact form</a>.
        </p>
      </div>
    </Container>
  );
}
