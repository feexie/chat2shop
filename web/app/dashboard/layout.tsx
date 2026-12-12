import { Wordmark } from "@/components/wordmark";
import { signOut } from "@/app/auth/actions";
import { NavLink } from "./nav-link";

// Shared frame for every dashboard page. It reads no session itself (so it
// stays in the static shell); each page checks the vendor inside <Suspense>.
export default function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 sm:py-8">
      <header className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-4">
          <Wordmark />
          <form action={signOut}>
            <button
              type="submit"
              className="min-h-11 rounded-xl border border-line bg-white px-3.5 text-sm font-semibold hover:bg-cream"
            >
              Sign out
            </button>
          </form>
        </div>
        <nav aria-label="Dashboard" className="-mx-1 flex gap-1 overflow-x-auto">
          <NavLink href="/dashboard">Home</NavLink>
          <NavLink href="/dashboard/categories">Categories</NavLink>
          <NavLink href="/dashboard/products">Products</NavLink>
          <NavLink href="/dashboard/orders">Orders</NavLink>
          <NavLink href="/dashboard/promos">Promos</NavLink>
          <NavLink href="/dashboard/settings">Settings</NavLink>
        </nav>
      </header>
      <main className="flex flex-col gap-6">{children}</main>
    </div>
  );
}
