import Link from "next/link";

const NAV_LINKS = [
  { href: "/admin", label: "Dashboard" },
  { href: "/admin/requests", label: "Requests" },
  { href: "/admin/instructor-submissions", label: "Instructor submissions" },
  { href: "/admin/contact-messages", label: "Contact messages" },
  { href: "/admin/sources", label: "Sources" },
  { href: "/admin/sync-logs", label: "Sync logs" },
];

export function AdminNav() {
  return (
    <nav aria-label="Admin" className="w-48 shrink-0">
      <ul className="flex flex-col gap-1 text-sm">
        {NAV_LINKS.map((link) => (
          <li key={link.href}>
            <Link
              href={link.href}
              className="block rounded-md px-3 py-2 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              {link.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
