import type { ReactNode } from "react";
import { AppButton } from "@/components/ui/button";

export function CrudPage({
  title,
  description,
  children,
  onCreate
}: {
  title: string;
  description?: string;
  children: ReactNode;
  onCreate?: () => void;
}) {
  return (
    <section className="crud-page">
      <div className="page-heading">
        <div><div className="page-kicker">مدیریت اطلاعات</div><h1>{title}</h1>{description && <p>{description}</p>}</div>
        <AppButton onClick={onCreate}>＋ ایجاد مورد جدید</AppButton>
      </div>
      {children}
    </section>
  );
}
