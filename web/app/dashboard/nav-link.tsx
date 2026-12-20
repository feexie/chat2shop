"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, type ReactNode } from "react";

type Props = { href: string; children: ReactNode };

// The address is unknown while /dashboard/products/[id] is prerendered, so the
// plain link is the fallback and the highlight follows at request time.
// Docs: node_modules/next/dist/docs/messages/blocking-prerender-client-hook.md
export function NavLink(props: Props) {
  return (
    <Suspense fallback={<LinkView {...props} active={false} />}>
      <CurrentLink {...props} />
    </Suspense>
  );
}

function CurrentLink(props: Props) {
  const pathname = usePathname();
  const active = props.href === "/dashboard" ? pathname === props.href : pathname.startsWith(props.href);
  return <LinkView {...props} active={active} />;
}

function LinkView({ href, children, active }: Props & { active: boolean }) {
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
