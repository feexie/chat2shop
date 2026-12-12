import Link from "next/link";

export function Wordmark() {
  return (
    <Link href="/" className="font-heading text-xl font-bold tracking-tight">
      Chat<span className="text-brand">2</span>Shop
    </Link>
  );
}
