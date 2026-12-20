import { INDUSTRY_TEMPLATES } from "@/lib/industry-templates";

/** Radio list of the industry templates, used by onboarding and Settings. Field name: industry. */
export function IndustryPicker({
  legend,
  hint,
  value,
  error,
  large = false,
}: {
  legend: string;
  hint: string;
  value: string;
  error?: string;
  /** A section heading, as on the Settings page. */
  large?: boolean;
}) {
  return (
    <fieldset
      className="flex min-w-0 flex-col gap-2"
      aria-describedby={error ? "industry-error" : "industry-hint"}
    >
      <legend className={large ? "mb-1 text-lg font-bold" : "mb-1 text-sm font-semibold"}>{legend}</legend>
      <p id="industry-hint" className={large ? "text-sm text-gray-600" : "text-sm text-gray-500"}>
        {hint}
      </p>
      {INDUSTRY_TEMPLATES.map((template) => (
        <label
          key={template.id}
          className="flex cursor-pointer gap-3 rounded-xl border border-line bg-white p-3 has-checked:border-brand has-checked:bg-brand/5"
        >
          <input
            type="radio"
            name="industry"
            value={template.id}
            defaultChecked={value === template.id}
            className="mt-1 size-4 shrink-0 accent-brand"
          />
          <span className="flex flex-col">
            <span className="font-semibold">{template.label}</span>
            <span className="text-sm text-gray-600">{template.description}</span>
          </span>
        </label>
      ))}
      {error && (
        <p id="industry-error" role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
    </fieldset>
  );
}
