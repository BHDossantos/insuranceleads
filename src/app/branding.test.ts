import { expect, it } from "vitest";
import RootLayout from "./layout";
import HomePage from "./page";
import PrivacyPage from "./privacy/page";
import TermsPage from "./terms/page";
import PolicyPlaceholder from "@/components/PolicyPlaceholder";

// Expand function components so the whole tree can be inspected without a DOM.
function expand(tree: any): any {
  if (Array.isArray(tree)) return tree.map(expand);
  if (!tree || typeof tree !== "object") return tree;
  if (typeof tree.type === "function") return expand(tree.type(tree.props));
  return { ...tree, props: { ...tree.props, children: expand(tree.props?.children) } };
}
function nodes(tree: any): any[] {
  if (!tree || typeof tree !== "object") return [];
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  return [tree, ...nodes(tree.props?.children)];
}
function text(tree: any): string {
  if (typeof tree === "string" || typeof tree === "number") return String(tree);
  if (Array.isArray(tree)) return tree.map(text).join("");
  return tree?.props ? text(tree.props.children) : "";
}
const hrefs = (tree: any) => nodes(tree).map((n) => n.props?.href).filter(Boolean);

it("brands the site as Thrust Insurance with both phone numbers and no operator link", () => {
  const layout = expand(RootLayout({ children: null }));
  const page = text(layout);
  expect(page).toContain("Thrust Insurance");
  expect(page).toContain("+1 (603) 930-8272");
  expect(page).toContain("+1 (857) 380-1011");
  expect(page).not.toMatch(/Insurance Lead Engine|Demo platform|Operator sign-in/);
  expect(hrefs(layout)).not.toContain("/operator");
  expect(hrefs(layout)).toEqual(expect.arrayContaining(["/privacy", "/terms", "tel:+16039308272", "tel:+18573801011"]));
});

it("removes the public agent entry point from the homepage", () => {
  const home = expand(HomePage());
  expect(text(home)).not.toContain("I'm an agent");
  expect(hrefs(home)).not.toContain("/agent");
});

it("serves placeholder privacy and terms pages that state no policy terms", () => {
  for (const [page, title] of [[PrivacyPage, "Privacy Policy"], [TermsPage, "Terms of Use"]] as const) {
    const tree = page();
    expect(tree.type).toBe(PolicyPlaceholder);
    const body = text(expand(tree));
    expect(body).toContain(title);
    expect(body).toContain("finalizing");
    expect(body).toContain("+1 (603) 930-8272");
  }
});
