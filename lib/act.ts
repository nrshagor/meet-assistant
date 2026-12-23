import { unstable_rethrow } from "next/navigation";
import { UserError } from "./errors.ts";

export type FormResult = { error?: string; ok?: string };

/** Runs a form action and turns failures into a message the form can show. */
export async function act(work: () => Promise<string | void>): Promise<FormResult> {
  try {
    return { ok: (await work()) || "" };
  } catch (e) {
    unstable_rethrow(e); // redirects are thrown too
    if (e instanceof UserError) return { error: e.message };
    console.error("action failed:", e);
    return { error: "Something went wrong. Please try again." };
  }
}

export const field = (form: FormData, name: string) => {
  const v = form.get(name);
  return typeof v === "string" ? v.trim() : "";
};

export function whole(form: FormData, name: string, label: string, min: number, max: number) {
  const n = Number(field(form, name) || NaN);
  if (!Number.isInteger(n) || n < min || n > max) throw new UserError(`${label} must be a whole number from ${min} to ${max}.`);
  return n;
}
