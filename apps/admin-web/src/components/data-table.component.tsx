import {
  type ColumnHelper,
  createColumnHelper,
  type RowData,
  tableFeatures,
  useTable,
} from '@tanstack/react-table';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

/** Tanpa fitur opsional (sorting/paging dilakukan server atau tidak dibutuhkan). */
export const dataTableFeatures = tableFeatures({});
export type DataTableFeatures = typeof dataTableFeatures;
/** Hasil `columnHelper<T>().columns([...])`. */
export type DataTableColumns<T extends RowData> = ReturnType<
  ColumnHelper<DataTableFeatures, T>['columns']
>;
export const columnHelper = <T extends RowData>() => createColumnHelper<DataTableFeatures, T>();

/**
 * Tabel data (pola data-table shadcn di atas TanStack Table v9).
 * `columns` harus stabil (module scope / useMemo); `data` dari TanStack Query sudah stabil.
 */
export function DataTable<T extends RowData>(props: {
  columns: DataTableColumns<T>;
  data: T[];
  caption?: string;
  getRowId?: (row: T, index: number) => string;
  /** Teks saat tidak ada baris (setelah filter). */
  empty?: string;
}) {
  const table = useTable<DataTableFeatures, T>({
    features: dataTableFeatures,
    columns: props.columns,
    data: props.data,
    ...(props.getRowId ? { getRowId: props.getRowId } : {}),
  });

  return (
    <div className="overflow-x-auto rounded-md border">
      <Table>
        {props.caption && <caption className="sr-only">{props.caption}</caption>}
        <TableHeader>
          {table.getHeaderGroups().map((group) => (
            <TableRow key={group.id}>
              {group.headers.map((header) => (
                <TableHead key={header.id} className="whitespace-nowrap">
                  {header.isPlaceholder ? null : <table.FlexRender header={header} />}
                </TableHead>
              ))}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {table.getRowModel().rows.length === 0 && props.empty && (
            <TableRow>
              <TableCell
                colSpan={props.columns.length}
                className="py-8 text-center text-muted-foreground"
              >
                {props.empty}
              </TableCell>
            </TableRow>
          )}
          {table.getRowModel().rows.map((row) => (
            <TableRow key={row.id}>
              {row.getAllCells().map((cell) => (
                <TableCell key={cell.id}>
                  <table.FlexRender cell={cell} />
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
