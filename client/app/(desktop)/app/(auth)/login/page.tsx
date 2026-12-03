import Link from "next/link";

export default function Login() {
  return (
    <div className="flex flex-1 items-center justify-center p-8">
      Login
      <p className="text-sm text-muted-foreground">
        No account yet?{" "}
        <Link
          href="/app/register/"
          className="text-foreground underline-offset-4 hover:underline"
        >
          Create one
        </Link>
      </p>
    </div>
  );
}
