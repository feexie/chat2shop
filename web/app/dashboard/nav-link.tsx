"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function NavLink({ href, children }: { href: string; children: React.ReactNode }) {
  const pathname = usePathname();
  const active = href === "/dashboard" ? pathname === href : pathname.startsWith(href);
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`flex min-h-11 items-center rounded-xl px-3 text-sm font-semibold ${
        active ? "bg-brand/10 text-brand" : "text-gray-600 hover:bg-white hover:text-ink"
      }`}
    >
      {children}
    </Link>
  );
}
