import Link from "next/link";

export default function Register() {
  return (
    <div className="flex flex-1 items-center justify-center p-8">
      Create Account
      <p className="text-sm text-muted-foreground">
        Already have an account?{" "}
        <Link
          href="/app/login/"
          className="text-foreground underline-offset-4 hover:underline"
        >
          Sign in
        </Link>
      </p>
    </div>
  );
}
