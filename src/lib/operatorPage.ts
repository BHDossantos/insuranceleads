import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { operatorAccess } from "./operatorAccess";

// Each page calls this before accessing data. A layout or middleware alone is
// insufficient because page rendering can run independently or in parallel.
// Callers must await it: in Next 15 request headers are only available async.
export async function requireOperatorPage(): Promise<void> {
  if (operatorAccess(await headers(), "GET")) notFound();
}
