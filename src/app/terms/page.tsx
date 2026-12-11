import type { Metadata } from "next";
import PolicyPlaceholder from "@/components/PolicyPlaceholder";
import { PLATFORM_NAME } from "@/lib/constants";

export const metadata: Metadata = { title: `Terms of Use · ${PLATFORM_NAME}` };

export default function TermsPage() {
  return <PolicyPlaceholder title="Terms of Use" />;
}
