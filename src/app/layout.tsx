import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";
import { CONTACT_PHONES, PLATFORM_NAME } from "@/lib/constants";

export const metadata: Metadata = {
  title: PLATFORM_NAME,
  description: `Request an insurance quote from ${PLATFORM_NAME}.`,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="border-b border-slate-200 bg-white">
          <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
            <Link href="/" className="flex items-center gap-2 font-bold text-brand-700">
              <span className="grid h-8 w-8 place-items-center rounded-lg bg-brand-600 text-white">TI</span>
              {PLATFORM_NAME}
            </Link>
            <nav className="flex items-center gap-4 text-sm font-medium text-slate-600">
              <Link href="/quote" className="hover:text-brand-700">
                Get a quote
              </Link>
            </nav>
          </div>
        </header>
        <main className="mx-auto max-w-6xl px-4 py-8">{children}</main>
        <footer className="border-t border-slate-200 bg-white">
          <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-6 text-sm text-slate-600 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <span className="font-semibold text-slate-800">{PLATFORM_NAME}</span>
              {" · Call "}
              {CONTACT_PHONES.map((p, i) => (
                <span key={p.tel}>
                  {i > 0 && " or "}
                  <a href={`tel:${p.tel}`} className="font-medium text-brand-700 hover:underline">
                    {p.display}
                  </a>
                </span>
              ))}
            </div>
            <nav className="flex gap-4 text-xs">
              <Link href="/privacy" className="hover:text-brand-700">Privacy Policy</Link>
              <Link href="/terms" className="hover:text-brand-700">Terms of Use</Link>
            </nav>
          </div>
        </footer>
      </body>
    </html>
  );
}
