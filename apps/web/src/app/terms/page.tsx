import type { Metadata } from "next";

import { Container } from "@/components/ui/container";

export const metadata: Metadata = {
  title: "Terms of use",
  description: "Terms for using CourseDeal.",
};

export default function TermsPage() {
  return (
    <Container className="max-w-2xl py-16">
      <h1 className="text-2xl font-bold text-foreground">Terms of use</h1>

      <div className="prose prose-sm mt-8 max-w-none text-foreground [&>h2]:mt-8 [&>h2]:text-lg [&>h2]:font-semibold [&>p]:mt-3 [&>ul]:mt-3 [&>ul]:list-disc [&>ul]:pl-6">
        <p>
          These terms apply to your use of CourseDeal. By using this site, you agree to them. If you
          don&apos;t agree, please don&apos;t use the site.
        </p>

        <h2>What CourseDeal is</h2>
        <p>
          CourseDeal is a course discovery marketplace. We list online courses and their prices, sourced
          only from platforms and instructors that have authorized us to do so, so you can find honest
          deals.
        </p>

        <h2>What CourseDeal is not</h2>
        <ul>
          <li>We do not sell courses, licenses, or logins directly.</li>
          <li>We never auto-purchase or redistribute course licenses or access on your behalf.</li>
          <li>
            We do not guarantee the availability, content, or outcome of any course listed — that is
            between you and the course provider.
          </li>
        </ul>

        <h2>Prices and offers</h2>
        <p>
          Prices are reported by the sources we list from, or by instructors through our course
          submission form, and are clearly labelled as &quot;list&quot;, &quot;advertised&quot;
          (instructor-reported, not independently verified), or &quot;verified&quot; (confirmed through
          an authorized feed). We never invent a price or discount, and an expired coupon is never shown
          as active. Always confirm the final price on the provider&apos;s own site before paying.
        </p>

        <h2>Requesting a course</h2>
        <p>
          When you submit the request form, we follow up by email with an official enrolment link or an
          officially authorized channel for that course. We don&apos;t purchase or transfer access to
          courses ourselves.
        </p>

        <h2>Submitting a course as an instructor</h2>
        <p>
          By submitting a course through our instructor form, you confirm that you own or represent that
          course and have the right to share the information you provide. Every submission is reviewed
          by an administrator before anything is published — submitting a course does not guarantee it
          will be listed.
        </p>

        <h2>Acceptable use</h2>
        <p>
          You agree not to misuse our forms (for example, submitting false information, spamming, or
          attempting to bypass our rate limits or captcha checks) or to scrape or republish our listings
          in bulk without permission.
        </p>

        <h2>Your data</h2>
        <p>
          See our <a href="/privacy">privacy notice</a> for what we collect through these forms and how
          to ask us to delete it.
        </p>

        <h2>Changes</h2>
        <p>We may update these terms as CourseDeal evolves. Continued use of the site after a change means you accept the updated terms.</p>

        <h2>Contact</h2>
        <p>
          Questions about these terms: use the <a href="/contact">contact form</a>.
        </p>
      </div>
    </Container>
  );
}
