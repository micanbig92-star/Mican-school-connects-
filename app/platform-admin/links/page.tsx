
import Link from "next/link";
import { redirect } from "next/navigation";
import { getPlatformAdmin } from "@/lib/supabase/platform-admin";

export const dynamic = "force-dynamic";

const sections = [
  {
    title: "Platform Overview",
    description: "Return to your main Super Admin dashboard.",
    href: "/platform-admin#overview",
    icon: "🏠",
  },
  {
    title: "All Registered Schools",
    description: "View and manage schools registered on MICAN.",
    href: "/platform-admin#schools",
    icon: "🏫",
  },
  {
    title: "School Applications",
    description: "Review applications and approve or reject schools.",
    href: "/platform-admin#applications",
    icon: "📋",
  },
  {
    title: "Platform Statistics",
    description: "View registration figures and platform summaries.",
    href: "/platform-admin#platform-summary",
    icon: "📊",
  },
  {
    title: "Live Learning Management",
    description: "Create, publish and manage live tutorials.",
    href: "/platform-admin/live-learning",
    icon: "🎥",
  },
  {
    title: "Live Learning Teachers",
    description: "Review teacher applications and manage teachers.",
    href: "/platform-admin/live-learning/teachers",
    icon: "👨‍🏫",
  },
  {
    title: "School Payment Verification",
    description: "Review and manage school tutorial payment requests.",
    href: "/platform-admin/live-learning/payments",
    icon: "💳",
  },
];

export default async function PrivateAdminLinksPage() {
  const user = await getPlatformAdmin();

  if (!user) redirect("/school-access");

  return (
    <main className="min-h-screen bg-slate-950 px-4 py-8 text-white sm:px-8">
      <div className="mx-auto max-w-5xl">
        <header className="mb-8 rounded-3xl border border-teal-800 bg-gradient-to-br from-slate-900 to-teal-950 p-7">
          <p className="text-xs font-bold tracking-[0.3em] text-teal-300">
            MICAN TECHNOLOGIES
          </p>

          <h1 className="mt-4 text-3xl font-black sm:text-4xl">
            Private Admin Links
          </h1>

          <p className="mt-3 text-sm leading-7 text-slate-300">
            Your private shortcut centre for managing MICAN SCHOOLS CONNECT.
            Only authenticated Super Administrators can access this page.
          </p>

          <p className="mt-4 break-all text-xs text-teal-300">
            Signed in as: {user.email}
          </p>
        </header>

        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold">All Admin Sections</h2>
            <p className="mt-1 text-sm text-slate-400">
              Select a section to open its management page.
            </p>
          </div>

          <Link
            href="/platform-admin"
            className="rounded-xl border border-slate-700 px-4 py-3 text-sm font-semibold text-white hover:bg-slate-800"
          >
            ← Main Dashboard
          </Link>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {sections.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="group rounded-2xl border border-slate-800 bg-slate-900 p-6 transition hover:border-teal-500 hover:bg-slate-900/80"
            >
              <div className="flex items-start justify-between gap-4">
                <span className="text-3xl">{item.icon}</span>
                <span className="text-teal-400 transition group-hover:translate-x-1">
                  →
                </span>
              </div>

              <h3 className="mt-5 text-lg font-bold text-white">
                {item.title}
              </h3>

              <p className="mt-2 text-sm leading-6 text-slate-400">
                {item.description}
              </p>
            </Link>
          ))}
        </div>

        <footer className="mt-10 border-t border-slate-800 pt-6 text-center">
          <p className="text-xs font-bold tracking-widest text-teal-300">
            MICAN TECHNOLOGIES
          </p>
          <p className="mt-2 text-xs text-slate-500">
            Private Super Administrator Workspace
          </p>
        </footer>
      </div>
    </main>
  );
}
