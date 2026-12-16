import type { Metadata } from "next";

import { RequestForm } from "@/components/forms/request-form";
import { Container } from "@/components/ui/container";

export const metadata: Metadata = {
  title: "Request a course",
  description: "Ask CourseDeal to help you get access to a course.",
};

export default function RequestPage() {
  return (
    <Container className="max-w-xl py-16">
      <h1 className="text-2xl font-bold text-foreground">Request a course</h1>
      <p className="mt-2 text-muted-foreground">
        Tell us which course you&apos;re interested in and we&apos;ll follow up by email with an official
        enrolment link or next steps.
      </p>
      <div className="mt-8">
        <RequestForm />
      </div>
    </Container>
  );
}
