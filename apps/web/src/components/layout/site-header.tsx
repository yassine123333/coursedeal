import Link from "next/link";

import { Container } from "@/components/ui/container";

const NAV_LINKS = [
  { href: "/categories", label: "Categories" },
  { href: "/popular", label: "Popular" },
  { href: "/recent", label: "Recently updated" },
  { href: "/request", label: "Request a course" },
];

export function SiteHeader() {
  return (
    <header className="border-b border-border">
      <Container className="flex h-16 items-center justify-between gap-4">
        <Link href="/" className="text-lg font-semibold text-foreground">
          CourseDeal
        </Link>
        <nav aria-label="Primary" className="hidden items-center gap-6 sm:flex">
          {NAV_LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="text-sm font-medium text-muted-foreground hover:text-foreground"
            >
              {link.label}
            </Link>
          ))}
        </nav>
        <form action="/search" method="get" role="search" className="flex items-center gap-2">
          <label htmlFor="site-search" className="sr-only">
            Search courses
          </label>
          <input
            id="site-search"
            name="q"
            type="search"
            placeholder="Search courses…"
            className="w-40 rounded-md border border-border bg-background px-3 py-1.5 text-sm sm:w-56"
          />
        </form>
      </Container>
    </header>
  );
}
