import type { Metadata } from "next";
import PolicyPlaceholder from "@/components/PolicyPlaceholder";
import { PLATFORM_NAME } from "@/lib/constants";

export const metadata: Metadata = { title: `Privacy Policy · ${PLATFORM_NAME}` };

export default function PrivacyPage() {
  return <PolicyPlaceholder title="Privacy Policy" />;
}
