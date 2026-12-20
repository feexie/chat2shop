import Link from "next/link";

export function ProductGone() {
  return (
    <div className="rounded-2xl border border-dashed border-line bg-white px-5 py-8 text-center">
      <p className="font-semibold">That product no longer exists</p>
      <Link href="/dashboard/products" className="mt-3 inline-block font-semibold text-brand">
        See all products
      </Link>
    </div>
  );
}
