import type { Metadata } from "next";

import { InstructorSubmissionForm } from "@/components/forms/instructor-submission-form";
import { Container } from "@/components/ui/container";

export const metadata: Metadata = {
  title: "Submit your course",
  description: "Instructors: submit your course and pricing for review on CourseDeal.",
};

export default function SubmitCoursePage() {
  return (
    <Container className="max-w-xl py-16">
      <h1 className="text-2xl font-bold text-foreground">Submit your course</h1>
      <p className="mt-2 text-muted-foreground">
        If you own or represent a course, submit it here. An admin reviews every submission before it
        appears on CourseDeal — nothing is listed automatically.
      </p>
      <div className="mt-8">
        <InstructorSubmissionForm />
      </div>
    </Container>
  );
}
