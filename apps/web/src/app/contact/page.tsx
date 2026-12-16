import type { Metadata } from "next";

import { ContactForm } from "@/components/forms/contact-form";
import { Container } from "@/components/ui/container";

export const metadata: Metadata = {
  title: "Contact us",
  description: "Get in touch with the CourseDeal team.",
};

export default function ContactPage() {
  return (
    <Container className="max-w-xl py-16">
      <h1 className="text-2xl font-bold text-foreground">Contact us</h1>
      <p className="mt-2 text-muted-foreground">
        Questions, corrections, or a source that wants to get listed — send us a message and we&apos;ll
        reply by email.
      </p>
      <div className="mt-8">
        <ContactForm />
      </div>
    </Container>
  );
}
