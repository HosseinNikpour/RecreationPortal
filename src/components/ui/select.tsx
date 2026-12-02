import type { SelectHTMLAttributes } from "react";

export type SelectOption = { value: string; label: string };

type Props = SelectHTMLAttributes<HTMLSelectElement> & {
  label?: string;
  options: SelectOption[];
  placeholder?: string;
};

export function AppSelect({ label, options, placeholder = "انتخاب کنید", id, ...props }: Props) {
  const selectId = id ?? props.name;
  return (
    <label className="field" htmlFor={selectId}>
      {label && <span className="field__label">{label}</span>}
      <select id={selectId} className="app-input app-select" {...props}>
        <option value="">{placeholder}</option>
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </label>
  );
}
