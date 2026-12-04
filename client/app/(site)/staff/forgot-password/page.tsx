import type { Metadata } from "next";
import { StaffForgotPasswordForm } from "@/components/site/staff/forgot-password-form";
import { StaffShell } from "@/components/site/staff/fields";
import { pageMetadata } from "@/lib/metadata";

export const metadata: Metadata = pageMetadata({
  title: "Reset your password",
  description: "Get a code by email to choose a new password.",
  path: "/staff/forgot-password/",
  index: false,
});

export default function StaffForgotPasswordPage() {
  return (
    <StaffShell
      title="Reset your password"
      description="We'll email you a code to choose a new password."
    >
      <StaffForgotPasswordForm />
    </StaffShell>
  );
}
