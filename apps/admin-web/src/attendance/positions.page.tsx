import { Plus } from 'lucide-react';
import { useState } from 'react';
import { ErrorState } from '@/components/error-state.component';
import { LoadingState } from '@/components/loading-state.component';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { notifyError, notifySuccess } from '@/lib/notify';
import { usePositionsQuery, useSavePositionMutation } from './positions.query';

/** Satu posisi: judul bisa diubah, kode tetap (dipakai slot & rekap). */
function PositionRow(props: { code: string; title: string }) {
  const save = useSavePositionMutation();
  const [title, setTitle] = useState(props.title);
  return (
    <form
      className="flex items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate(
          { code: props.code, title },
          {
            onSuccess: () => notifySuccess(`Posisi ${props.code} disimpan`),
            onError: (err) => notifyError('Gagal menyimpan posisi', err),
          },
        );
      }}
    >
      <span className="w-14 shrink-0 font-mono text-sm font-semibold">{props.code}</span>
      <Input
        aria-label={`Judul posisi ${props.code}`}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
      />
      <Button
        type="submit"
        size="sm"
        variant="outline"
        disabled={save.isPending || !title.trim() || title === props.title}
      >
        Simpan
      </Button>
    </form>
  );
}

/** Kelola posisi (settings:manage) — dipakai saat membuat slot interview. */
export function PositionsCard() {
  const positions = usePositionsQuery();
  const save = useSavePositionMutation();
  const [code, setCode] = useState('');
  const [title, setTitle] = useState('');

  return (
    <Card className="gap-4">
      <CardHeader>
        <CardTitle>Posisi</CardTitle>
        <CardDescription>
          Posisi yang bisa dipilih saat membuat jadwal interview. Kode tidak bisa diubah setelah
          dipakai; judul bisa.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {positions.isPending ? (
          <LoadingState rows={2} />
        ) : positions.isError ? (
          <ErrorState error={positions.error} onRetry={() => positions.refetch()} />
        ) : (
          positions.data.map((p) => <PositionRow key={p.code} code={p.code} title={p.title} />)
        )}
        <form
          className="flex flex-wrap items-end gap-2 border-t pt-3"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate(
              { code, title },
              {
                onSuccess: (p) => {
                  notifySuccess(`Posisi ${p.code} ditambahkan`);
                  setCode('');
                  setTitle('');
                },
                onError: (err) => notifyError('Gagal menambah posisi', err),
              },
            );
          }}
        >
          <div className="grid gap-1.5">
            <Label htmlFor="new-position-code">Kode</Label>
            <Input
              id="new-position-code"
              className="w-24 font-mono uppercase"
              maxLength={20}
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
          </div>
          <div className="grid min-w-48 flex-1 gap-1.5">
            <Label htmlFor="new-position-title">Judul</Label>
            <Input
              id="new-position-title"
              placeholder="mis. Staff Gudang"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>
          <Button type="submit" disabled={save.isPending || !code.trim() || !title.trim()}>
            <Plus /> Tambah
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
