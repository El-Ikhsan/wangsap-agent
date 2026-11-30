import { Download } from 'lucide-react';
import { usePermission } from '@/access/auth.query';
import { EmptyState } from '@/components/empty-state.component';
import { ErrorState } from '@/components/error-state.component';
import { LoadingState } from '@/components/loading-state.component';
import { PageHeader } from '@/components/page-header.component';
import { Button } from '@/components/ui/button';
import { exportCsvUrl, useRecapCountsQuery, useRecapDetailsQuery } from './recap.query';
import { RecapFilters, useRecapFilter } from './recap-filters.component';
import { RecapDetailTable, RecapSummaryTable } from './recap-tables.component';

export function RecapPage() {
  const [filter, setFilter] = useRecapFilter();
  const counts = useRecapCountsQuery(filter);
  const details = useRecapDetailsQuery(filter);
  const canExport = usePermission('export:all');

  return (
    <>
      <PageHeader
        title="Rekap"
        description="Konfirmasi kehadiran per tanggal, posisi, dan status."
        actions={
          canExport && (
            <Button asChild variant="outline">
              <a href={exportCsvUrl(filter)} download>
                <Download /> Export CSV
              </a>
            </Button>
          )
        }
      />
      <RecapFilters filter={filter} onChange={setFilter} />

      <section className="mt-6 space-y-2" aria-labelledby="recap-summary">
        <h2 id="recap-summary" className="font-medium">
          Ringkasan
        </h2>
        {counts.isPending ? (
          <LoadingState rows={3} />
        ) : counts.isError ? (
          <ErrorState error={counts.error} onRetry={() => counts.refetch()} />
        ) : counts.data.length === 0 ? (
          <EmptyState
            title="Tidak ada interview pada rentang ini"
            description="Ubah rentang tanggal atau filter posisi/bot."
          />
        ) : (
          <RecapSummaryTable items={counts.data} />
        )}
      </section>

      <section className="mt-6 space-y-2" aria-labelledby="recap-details">
        <h2 id="recap-details" className="font-medium">
          Detail kandidat
        </h2>
        {details.isPending ? (
          <LoadingState rows={5} />
        ) : details.isError ? (
          <ErrorState error={details.error} onRetry={() => details.refetch()} />
        ) : details.data.length === 0 ? (
          <EmptyState title="Belum ada kandidat" />
        ) : (
          <RecapDetailTable items={details.data} />
        )}
      </section>
    </>
  );
}
