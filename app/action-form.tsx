"use client";
import { startTransition, useActionState } from "react";
import type { FormResult } from "../lib/act.ts";

type Props = {
  action: (prev: FormResult, form: FormData) => Promise<FormResult>;
  submit: string; children?: React.ReactNode; confirm?: string; quiet?: boolean; className?: string;
};

/** A form that shows the action's message and, unlike a plain action form, keeps what was typed after an error. */
export default function ActionForm({ action, submit, children, confirm: question, quiet, className = "form" }: Props) {
  const [state, dispatch, pending] = useActionState(action, {});
  return (
    <form className={className} onSubmit={(e) => {
      e.preventDefault();
      if (question && !confirm(question)) return;
      const data = new FormData(e.currentTarget);
      startTransition(() => dispatch(data));
    }}>
      {children}
      {state.error && <p className="error" role="alert">{state.error}</p>}
      {state.ok && <p className="ok" role="status">{state.ok}</p>}
      <button disabled={pending} className={quiet ? "quiet" : ""}>{pending ? "Please wait" : submit}</button>
    </form>
  );
}
