// Platform-level constants. In production these would come from agency config.

export const PLATFORM_NAME = "Thrust Insurance";

// The specific named seller/agency shown in the TCPA one-to-one disclosure.
// One-to-one consent requires naming the exact business that will contact the
// consumer — not a vague "and our marketing partners".
export const DEFAULT_AGENCY_NAME = "Thrust Insurance";

// Public contact numbers shown in the site footer, legal pages and SMS HELP reply.
export const CONTACT_PHONES = [
  { display: "+1 (603) 930-8272", tel: "+16039308272" },
  { display: "+1 (857) 380-1011", tel: "+18573801011" },
] as const;

// Shown when a quote request can't be saved (database or server down, or the
// network drops). Retrying may not help, so both always offer a phone number.
const INTAKE_PHONE_LINE = `call or text us at ${CONTACT_PHONES[0].display} and we'll take it by phone.`;
export const INTAKE_UNAVAILABLE_MESSAGE = `We couldn't save your quote request just now. Please ${INTAKE_PHONE_LINE}`;
export const INTAKE_NETWORK_MESSAGE = `Network error. Check your connection and try again. If it keeps failing, ${INTAKE_PHONE_LINE}`;

// Bump these whenever the consent wording or the linked policies change, so each
// stored ConsentRecord shows exactly which version the consumer agreed to.
// 2026-12: agency renamed to Thrust Insurance; SMS consent split into its own optional box.
export const PRIVACY_POLICY_VERSION = "2026-12";
export const TERMS_VERSION = "2026-12";
export const TCPA_VERSION = "2026-12";

// Required consent: contact about this quote request by phone call and email only.
// It deliberately does not cover text messages; those need the separate SMS box.
export function buildConsentText(agencyName: string): string {
  return (
    `By checking this box and clicking submit, I give my prior express written consent for ` +
    `${agencyName} (a licensed insurance agency) to contact me about my insurance quote request ` +
    `by phone call and email at the phone number and email address I provided, including by ` +
    `autodialed or prerecorded calls, even if my number is on a Do Not Call list. This consent ` +
    `does not cover text messages. Consent is not a condition of purchase. I can ask to stop ` +
    `calls or unsubscribe from emails at any time. I agree to the Privacy Policy and Terms of Use.`
  );
}

// Optional, separate SMS consent. Never required and never implied by the box above.
export function buildSmsConsentText(agencyName: string): string {
  return (
    `Optional: I agree to receive text messages from ${agencyName} about my insurance quote ` +
    `request at the mobile number I provided, which may be sent using automated technology. ` +
    `Message frequency varies. Msg & data rates may apply. Reply STOP to opt out, HELP for help. ` +
    `Consent is not a condition of purchase.`
  );
}

// The exact text stored on the ConsentRecord: the required call/email consent, plus
// the SMS disclosure only when the consumer ticked the optional SMS box.
export function buildConsentRecordText(agencyName: string, smsConsent: boolean): string {
  const base = buildConsentText(agencyName);
  return smsConsent ? `${base}

${buildSmsConsentText(agencyName)}` : base;
}

export const US_STATES = [
  "AL","AK","AZ","AR","CA","CO","CT","DE","FL","GA","HI","ID","IL","IN","IA","KS","KY","LA","ME",
  "MD","MA","MI","MN","MS","MO","MT","NE","NV","NH","NJ","NM","NY","NC","ND","OH","OK","OR","PA",
  "RI","SC","SD","TN","TX","UT","VT","VA","WA","WV","WI","WY","DC",
];
