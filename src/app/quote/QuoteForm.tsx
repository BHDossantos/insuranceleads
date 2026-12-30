"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { validateProductDetails } from "@/lib/validateDetails";
import { initialQuoteProduct, reviewDetails, validateQuoteContact } from "@/lib/quoteReview";
import { PRODUCTS, getProduct, type FormField } from "@/lib/products";
import {
  DEFAULT_AGENCY_NAME,
  buildConsentText,
  buildConsentRecordText,
  buildSmsConsentText,
  US_STATES,
  PRIVACY_POLICY_VERSION,
  TERMS_VERSION,
  TCPA_VERSION,
  INTAKE_UNAVAILABLE_MESSAGE,
  INTAKE_NETWORK_MESSAGE,
} from "@/lib/constants";
import { HONEYPOT_FIELD } from "@/lib/intakeGuard";

type Details = Record<string, string | boolean>;

const STEP_LABELS = ["Product", "About you", "Details", "Review", "Consent"];

export default function QuoteForm() {
  const router = useRouter();
  const params = useSearchParams();
  const initialProduct = initialQuoteProduct(params.get("product"));

  const [step, setStep] = useState(initialProduct ? 1 : 0);
  const [product, setProduct] = useState(initialProduct);
  const [contact, setContact] = useState({
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    state: "",
    zip: "",
  });
  const [details, setDetails] = useState<Details>({});
  // contact = required consent to calls and email about this quote.
  // sms = separate, optional text-message consent; nothing else ever sets it.
  const [consent, setConsent] = useState({ contact: false, sms: false });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Hidden honeypot: people never see or fill it; bots that fill every field do.
  const [honeypot, setHoneypot] = useState("");

  const def = useMemo(() => getProduct(product), [product]);
  const consentText = buildConsentText(DEFAULT_AGENCY_NAME);
  const smsConsentText = buildSmsConsentText(DEFAULT_AGENCY_NAME);

  function renderField(f: FormField) {
    const value = details[f.name];
    const set = (v: string | boolean) => setDetails((d) => ({ ...d, [f.name]: v }));

    if (f.type === "boolean") {
      return (
        <label key={f.name} className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2">
          <span className="text-sm text-slate-700">{f.label}</span>
          <input
            type="checkbox"
            checked={Boolean(value)}
            onChange={(e) => set(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-brand-600"
          />
        </label>
      );
    }
    if (f.type === "select") {
      return (
        <div key={f.name}>
          <label htmlFor={`detail-${f.name}`} className="label">{f.label}{f.required && " *"}</label>
          <select id={`detail-${f.name}`} className="input" value={String(value ?? "")} onChange={(e) => set(e.target.value)}>
            <option value="">Select…</option>
            {f.options?.map((o) => (
              <option key={o} value={o}>{o}</option>
            ))}
          </select>
        </div>
      );
    }
    return (
      <div key={f.name}>
        <label htmlFor={`detail-${f.name}`} className="label">{f.label}{f.required && " *"}</label>
        <input
          id={`detail-${f.name}`}
          className="input"
          min={f.type === "number" ? 0 : undefined}
          type={f.type === "number" ? "number" : f.type === "date" ? "date" : "text"}
          value={String(value ?? "")}
          placeholder={f.placeholder}
          onChange={(e) => set(e.target.value)}
        />
        {f.help && <p className="mt-1 text-xs text-slate-500">{f.help}</p>}
      </div>
    );
  }

  function validateContact(): string | null {
    return validateQuoteContact(contact);
  }

  function validateDetails(): string | null {
    return validateProductDetails(def, details);
  }

  async function submit() {
    setError(null);
    const validationError = validateContact() || validateDetails();
    if (validationError) {
      setError(validationError);
      return;
    }
    if (!consent.contact) {
      setError("You must provide consent to be contacted by phone call and email.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productType: product,
          firstName: contact.firstName,
          lastName: contact.lastName,
          email: contact.email,
          phone: contact.phone,
          state: contact.state,
          zip: contact.zip || undefined,
          details,
          [HONEYPOT_FIELD]: honeypot,
          consent: {
            agencyName: DEFAULT_AGENCY_NAME,
            // The wording shown here; the server stores its own copy for this version.
            consentText: buildConsentRecordText(DEFAULT_AGENCY_NAME, consent.sms),
            tcpaConsent: consent.contact,
            smsConsent: consent.sms,
            emailConsent: consent.contact,
            phoneConsent: consent.contact,
            tcpaVersion: TCPA_VERSION,
            privacyPolicyVersion: PRIVACY_POLICY_VERSION,
            termsVersion: TERMS_VERSION,
            landingPageUrl: typeof window !== "undefined" ? window.location.href : undefined,
            campaignSource: params.get("utm_source") ?? undefined,
          },
        }),
      });
      // A crashed server can answer with HTML or nothing; don't call that a network error.
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        const errors: string[] = Array.isArray(data.errors) && data.errors.length ? data.errors : [INTAKE_UNAVAILABLE_MESSAGE];
        setError(errors.join(" "));
        setSubmitting(false);
        return;
      }
      router.push("/quote/thank-you");
    } catch {
      setError(INTAKE_NETWORK_MESSAGE);
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      {/* Progress */}
      <ol aria-label="Quote request progress" className="grid grid-cols-5 gap-2">
        {STEP_LABELS.map((label, i) => (
          <li key={label} aria-current={i === step ? "step" : undefined} className="flex flex-col items-center gap-2 text-center">
            <div
              className={`grid h-8 w-8 place-items-center rounded-full text-xs font-bold ${
                i <= step ? "bg-brand-600 text-white" : "bg-slate-200 text-slate-500"
              }`}
            >
              {i + 1}
            </div>
            <span className={`text-xs sm:text-sm ${i <= step ? "text-slate-900" : "text-slate-400"}`}>{label}</span>
          </li>
        ))}
      </ol>

      {error && (
        <div role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700 ring-1 ring-red-200">{error}</div>
      )}

      {/* Step 0: product */}
      {step === 0 && (
        <div className="card space-y-4">
          <h2 className="text-xl font-bold">What do you want to insure?</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {PRODUCTS.map((p) => (
              <button
                key={p.slug}
                onClick={() => {
                  setProduct(p.slug);
                  setDetails({});
                  setStep(1);
                }}
                className={`rounded-lg border p-4 text-left transition hover:border-brand-400 ${
                  product === p.slug ? "border-brand-500 bg-brand-50" : "border-slate-200"
                }`}
              >
                <div className="font-semibold">{p.label}</div>
                <div className="text-sm text-slate-600">{p.tagline}</div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Step 1: contact */}
      {step === 1 && (
        <div className="card space-y-4">
          <h2 className="text-xl font-bold">Tell us about you</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="contact-firstName" className="label">First name *</label>
              <input id="contact-firstName" autoComplete="given-name" className="input" value={contact.firstName} onChange={(e) => setContact({ ...contact, firstName: e.target.value })} />
            </div>
            <div>
              <label htmlFor="contact-lastName" className="label">Last name *</label>
              <input id="contact-lastName" autoComplete="family-name" className="input" value={contact.lastName} onChange={(e) => setContact({ ...contact, lastName: e.target.value })} />
            </div>
            <div>
              <label htmlFor="contact-email" className="label">Email *</label>
              <input id="contact-email" autoComplete="email" className="input" type="email" value={contact.email} onChange={(e) => setContact({ ...contact, email: e.target.value })} />
            </div>
            <div>
              <label htmlFor="contact-phone" className="label">Phone *</label>
              <input id="contact-phone" autoComplete="tel" type="tel" inputMode="tel" className="input" value={contact.phone} onChange={(e) => setContact({ ...contact, phone: e.target.value })} placeholder="(555) 123-4567" />
            </div>
            <div>
              <label htmlFor="contact-state" className="label">State *</label>
              <select id="contact-state" autoComplete="address-level1" className="input" value={contact.state} onChange={(e) => setContact({ ...contact, state: e.target.value })}>
                <option value="">Select…</option>
                {US_STATES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="contact-zip" className="label">ZIP</label>
              <input id="contact-zip" autoComplete="postal-code" inputMode="numeric" className="input" value={contact.zip} onChange={(e) => setContact({ ...contact, zip: e.target.value })} />
            </div>
          </div>
          <div className="flex justify-between">
            <button className="btn-secondary" onClick={() => setStep(0)}>Back</button>
            <button
              className="btn-primary"
              onClick={() => {
                const err = validateContact();
                if (err) return setError(err);
                setError(null);
                setStep(2);
              }}
            >
              Continue
            </button>
          </div>
        </div>
      )}

      {/* Step 2: details */}
      {step === 2 && def && (
        <div className="card space-y-4">
          <h2 className="text-xl font-bold">{def.label} details</h2>
          <p className="text-sm text-slate-600">The more you share, the better we can match you.</p>
          <div className="grid gap-4 sm:grid-cols-2">{def.fields.map(renderField)}</div>
          <div className="flex justify-between">
            <button className="btn-secondary" onClick={() => setStep(1)}>Back</button>
            <button
              className="btn-primary"
              onClick={() => {
                const err = validateDetails();
                if (err) return setError(err);
                setError(null);
                setStep(3);
              }}
            >
              Continue
            </button>
          </div>
        </div>
      )}

      {/* Review stays in memory; no details are submitted until consent. */}
      {step === 3 && def && (
        <div className="card space-y-4">
          <h2 className="text-xl font-bold">Review your request</h2>
          <p className="text-sm text-slate-600">Check your information before continuing to consent. This is a request for contact, not an insurance quote or coverage confirmation.</p>
          <div className="flex justify-between gap-3">
            <div><h3 className="font-semibold">Product</h3><p>{def.label}</p></div>
            <button className="btn-secondary" onClick={() => setStep(0)}>Edit product</button>
          </div>
          <div className="flex justify-between gap-3">
            <div className="min-w-0 break-words"><h3 className="font-semibold">Contact details</h3>
              <p>{contact.firstName} {contact.lastName}</p><p>{contact.email}</p><p>{contact.phone}</p>
              <p>{contact.state} {contact.zip}</p>
            </div>
            <button className="btn-secondary self-start" onClick={() => setStep(1)}>Edit contact</button>
          </div>
          <div><div className="flex justify-between gap-3"><h3 className="font-semibold">{def.label} details</h3>
            <button className="btn-secondary" onClick={() => setStep(2)}>Edit details</button></div>
            <dl className="mt-3 space-y-2">
              {reviewDetails(def, details).map(({ label, value }) => (
                <div key={label} className="flex justify-between gap-4 text-sm"><dt>{label}</dt><dd className="break-words text-right">{value}</dd></div>
              ))}
            </dl>
          </div>
          <div className="flex justify-between">
            <button className="btn-secondary" onClick={() => setStep(2)}>Back</button>
            <button className="btn-primary" onClick={() => { setError(null); setStep(4); }}>Continue to consent</button>
          </div>
        </div>
      )}

      {/* Step 4: consent */}
      {step === 4 && (
        <div className="card space-y-4">
          <h2 className="text-xl font-bold">Consent to be contacted</h2>
          <div className="rounded-lg bg-slate-50 p-4 text-sm text-slate-700 ring-1 ring-slate-200">
            {consentText}
            <p className="mt-2">
              Read the <Link href="/privacy" className="font-medium text-brand-700 underline">Privacy Policy</Link> and{" "}
              <Link href="/terms" className="font-medium text-brand-700 underline">Terms of Use</Link>.
            </p>
          </div>
          <label className="flex items-start gap-3">
            <input
              type="checkbox"
              className="mt-1 h-4 w-4 rounded border-slate-300 text-brand-600"
              checked={consent.contact}
              onChange={(e) => setConsent({ ...consent, contact: e.target.checked })}
            />
            <span className="text-sm text-slate-700">
              I agree to the above and consent for <strong>{DEFAULT_AGENCY_NAME}</strong> to contact me about my
              quote request by phone call and email. *
            </span>
          </label>

          <label className="flex items-start gap-3 rounded-lg border border-slate-200 p-3">
            <input
              type="checkbox"
              className="mt-1 h-4 w-4 rounded border-slate-300 text-brand-600"
              checked={consent.sms}
              onChange={(e) => setConsent({ ...consent, sms: e.target.checked })}
            />
            <span className="text-sm text-slate-700">{smsConsentText}</span>
          </label>

          {/* Honeypot: off-screen and hidden from assistive tech; left empty by people. */}
          <div aria-hidden="true" className="absolute -left-[10000px] top-auto h-px w-px overflow-hidden">
            <label>
              Leave this field empty
              <input
                type="text"
                name={HONEYPOT_FIELD}
                tabIndex={-1}
                autoComplete="off"
                value={honeypot}
                onChange={(e) => setHoneypot(e.target.value)}
              />
            </label>
          </div>

          <div className="flex justify-between">
            <button className="btn-secondary" disabled={submitting} onClick={() => setStep(3)}>Back</button>
            <button className="btn-primary" onClick={submit} disabled={submitting}>
              {submitting ? "Submitting…" : "Submit request"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
