"use client";

import { useActionState } from "react";
import type { FormState } from "@/app/actions/auth";

export interface Field {
  name: string;
  label: string;
  type: "text" | "password";
  autoComplete: string;
}

export function AuthForm({
  action,
  fields,
  submitLabel,
}: {
  action: (prev: FormState | undefined, formData: FormData) => Promise<FormState>;
  fields: Field[];
  submitLabel: string;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);

  return (
    <form action={formAction} className="flex flex-col gap-4">
      {fields.map((f) => {
        const errors = state?.fieldErrors?.[f.name];
        return (
          <label key={f.name} className="flex flex-col gap-1.5 text-sm">
            <span className="text-muted">{f.label}</span>
            <input
              name={f.name}
              type={f.type}
              autoComplete={f.autoComplete}
              required
              autoCapitalize="none"
              spellCheck={false}
              aria-invalid={errors ? true : undefined}
              className="h-11 rounded-lg border border-line bg-surface-2 px-3 text-base text-ink placeholder:text-muted"
            />
            {errors?.map((e) => (
              <span key={e} className="text-danger">
                {e}
              </span>
            ))}
          </label>
        );
      })}
      {state?.error && (
        <p role="alert" className="text-sm text-danger">
          {state.error}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="h-11 rounded-lg bg-accent font-medium text-accent-ink transition-opacity disabled:opacity-60"
      >
        {pending ? "処理中…" : submitLabel}
      </button>
    </form>
  );
}
