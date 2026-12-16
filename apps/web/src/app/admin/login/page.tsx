import type { Metadata } from "next";

import { AdminLoginForm } from "@/components/forms/admin-login-form";
import { Container } from "@/components/ui/container";

export const metadata: Metadata = {
  title: "Admin sign in",
  robots: { index: false, follow: false },
};

export default function AdminLoginPage() {
  return (
    <Container className="max-w-sm py-20">
      <h1 className="text-xl font-bold text-foreground">Admin sign in</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        We&apos;ll email you a link — no password needed.
      </p>
      <div className="mt-6">
        <AdminLoginForm />
      </div>
    </Container>
  );
}
