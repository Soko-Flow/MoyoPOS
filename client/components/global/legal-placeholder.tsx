export function LegalPlaceholder({ title }: { title: string }) {
  return (
    <section className="mx-auto w-full max-w-3xl px-4 py-16">
      <h1 className="text-4xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-6 text-muted-foreground">This page is being written.</p>
    </section>
  );
}
