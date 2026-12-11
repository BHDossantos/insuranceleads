import Link from "next/link";
import { CONTACT_PHONES, PLATFORM_NAME } from "@/lib/constants";

// Placeholder for a legal page whose final text has not been supplied yet.
// It deliberately states no policy terms of its own.
export default function PolicyPlaceholder({ title }: { title: string }) {
  return (
    <div className="mx-auto max-w-2xl">
      <div className="card space-y-4">
        <h1 className="text-2xl font-bold">{title}</h1>
        <p className="text-slate-700">
          {PLATFORM_NAME} is finalizing this {title.toLowerCase()}. The full text will be published on
          this page.
        </p>
        <p className="text-slate-700">
          If you have a question in the meantime, please call us at{" "}
          {CONTACT_PHONES.map((p, i) => (
            <span key={p.tel}>
              {i > 0 && " or "}
              <a href={`tel:${p.tel}`} className="font-medium text-brand-700 underline">
                {p.display}
              </a>
            </span>
          ))}
          .
        </p>
        <Link href="/" className="btn-secondary inline-block">Back to home</Link>
      </div>
    </div>
  );
}
