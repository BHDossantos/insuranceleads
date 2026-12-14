// Zod, configured for this app. Import `z` from here, not from "zod", so every
// schema shares the same error messages.
//
// Zod 4 changed its default error wording ("Invalid input: expected string,
// received undefined" instead of "Required"). POST /leads returns these messages
// to the quote form and the admin API returns them to the operator screens, so
// this error map keeps the zod 3 wording. Messages set on a schema itself (such
// as the agency-name message in leadService) still take precedence.

import { z } from "zod";

type RawIssue = Parameters<z.core.$ZodErrorMap>[0];

/** The type name zod 3 reported as "received" for a value. */
function receivedType(data: unknown): string {
  switch (typeof data) {
    case "undefined":
      return "undefined";
    case "string":
      return "string";
    case "number":
      return Number.isNaN(data) ? "nan" : "number";
    case "boolean":
      return "boolean";
    case "function":
      return "function";
    case "bigint":
      return "bigint";
    case "symbol":
      return "symbol";
    case "object": {
      if (Array.isArray(data)) return "array";
      if (data === null) return "null";
      const maybePromise = data as { then?: unknown; catch?: unknown };
      if (typeof maybePromise.then === "function" && typeof maybePromise.catch === "function") return "promise";
      if (data instanceof Map) return "map";
      if (data instanceof Set) return "set";
      if (data instanceof Date) return "date";
      return "object";
    }
    default:
      return "unknown";
  }
}

function joinValues(values: readonly unknown[]): string {
  return values.map((v) => (typeof v === "string" ? `'${v}'` : String(v))).join(" | ");
}

/** Zod 3's default English messages, for the issue kinds this app's schemas raise. */
export function zod3StyleMessage(issue: RawIssue): string | undefined {
  switch (issue.code) {
    case "invalid_type": {
      if (issue.input === undefined) return "Required";
      // Zod 3 reported a non-integer for .int() as "Expected integer, received float".
      if (issue.expected === "int") {
        return typeof issue.input === "number" && Number.isFinite(issue.input)
          ? "Expected integer, received float"
          : `Expected number, received ${receivedType(issue.input)}`;
      }
      // Zod 3 called a record an object.
      const expected = issue.expected === "record" ? "object" : issue.expected;
      return `Expected ${expected}, received ${receivedType(issue.input)}`;
    }
    case "invalid_union":
      return "Invalid input";
    case "invalid_value":
      return `Invalid enum value. Expected ${joinValues(issue.values)}, received '${String(issue.input)}'`;
    case "too_small": {
      const { minimum, inclusive, exact } = issue;
      switch (issue.origin) {
        case "string":
          return `String must contain ${exact ? "exactly" : inclusive ? "at least" : "over"} ${minimum} character(s)`;
        case "array":
          return `Array must contain ${exact ? "exactly" : inclusive ? "at least" : "more than"} ${minimum} element(s)`;
        case "number":
        case "int":
        case "bigint":
          return `Number must be ${exact ? "exactly equal to " : inclusive ? "greater than or equal to " : "greater than "}${minimum}`;
        default:
          return "Invalid input";
      }
    }
    case "too_big": {
      const { maximum, inclusive, exact } = issue;
      switch (issue.origin) {
        case "string":
          return `String must contain ${exact ? "exactly" : inclusive ? "at most" : "under"} ${maximum} character(s)`;
        case "array":
          return `Array must contain ${exact ? "exactly" : inclusive ? "at most" : "less than"} ${maximum} element(s)`;
        case "number":
        case "int":
          return `Number must be ${exact ? "exactly" : inclusive ? "less than or equal to" : "less than"} ${maximum}`;
        case "bigint":
          return `BigInt must be ${exact ? "exactly" : inclusive ? "less than or equal to" : "less than"} ${maximum}`;
        default:
          return "Invalid input";
      }
    }
    case "custom":
      return "Invalid input";
    default:
      // Anything else keeps zod's own message.
      return undefined;
  }
}

z.config({ customError: zod3StyleMessage });

export { z };
