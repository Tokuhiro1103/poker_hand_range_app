export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-8 px-4 py-12">
      <header className="flex flex-col gap-1">
        <p className="text-sm tracking-widest text-accent">RANGE NOTES</p>
        <p className="text-muted">プリフロップレンジの記録と比較</p>
      </header>
      <div className="rounded-2xl border border-line bg-surface p-6">{children}</div>
    </main>
  );
}
