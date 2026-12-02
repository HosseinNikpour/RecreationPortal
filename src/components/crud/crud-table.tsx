import type { ReactNode } from "react";

export type CrudColumn<T> = {
  key: string;
  title: string;
  render: (row: T) => ReactNode;
};

export function CrudTable<T extends { id: string }>({
  columns,
  rows,
  emptyText = "اطلاعاتی برای نمایش وجود ندارد."
}: {
  columns: CrudColumn<T>[];
  rows: T[];
  emptyText?: string;
}) {
  return (
    <div className="table-wrap">
      <table className="data-table">
        <thead><tr>{columns.map((column) => <th key={column.key}>{column.title}</th>)}<th>عملیات</th></tr></thead>
        <tbody>
          {rows.length === 0 ? <tr><td className="empty-cell" colSpan={columns.length + 1}>{emptyText}</td></tr> :
            rows.map((row) => <tr key={row.id}>
              {columns.map((column) => <td key={column.key}>{column.render(row)}</td>)}
              <td><div className="row-actions"><button type="button">ویرایش</button><button type="button" className="text-danger">حذف</button></div></td>
            </tr>)}
        </tbody>
      </table>
    </div>
  );
}
