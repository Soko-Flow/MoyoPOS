import type { Metadata } from "next";
import { StaffSignIn } from "@/components/site/staff/staff-sign-in";
import { pageMetadata } from "@/lib/metadata";

export const metadata: Metadata = pageMetadata({
  title: "Staff sign-in",
  description: "Sign in to see your role, PIN and activity.",
  path: "/staff/sign-in/",
  index: false,
});

export default function StaffSignInPage() {
  return <StaffSignIn />;
}
