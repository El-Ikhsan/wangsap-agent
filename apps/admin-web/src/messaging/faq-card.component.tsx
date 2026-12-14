import { zodResolver } from '@hookform/resolvers/zod';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { ConfirmDialog } from '@/components/confirm-dialog.component';
import { EmptyState } from '@/components/empty-state.component';
import { ErrorState } from '@/components/error-state.component';
import { FormField } from '@/components/form-field.component';
import { LoadingState } from '@/components/loading-state.component';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { ApiError, fieldErrors } from '@/lib/api';
import { notifyError, notifySuccess } from '@/lib/notify';
import {
  type Faq,
  type Scope,
  useDeleteFaqMutation,
  useFaqQuery,
  useSaveFaqMutation,
} from './assistant.query';
import { type FaqValues, faqSchema, splitKeywords } from './assistant.schema';

function FaqDialog(props: {
  scope: Scope;
  faq: Faq | null;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const save = useSaveFaqMutation(props.scope);
  const form = useForm<FaqValues>({
    resolver: zodResolver(faqSchema),
    defaultValues: { key: '', question: '', keywords: '', body: '' },
  });
  const errors = form.formState.errors;

  useEffect(() => {
    if (!props.open) return;
    const f = props.faq;
    form.reset({
      key: f?.key ?? '',
      question: f?.question ?? '',
      keywords: f?.keywords.join(', ') ?? '',
      body: f?.body ?? '',
    });
  }, [props.open, props.faq, form]);

  const onSubmit = form.handleSubmit((v) =>
    save.mutate(
      {
        ...(props.faq ? { id: props.faq.id } : {}),
        json: {
          key: v.key,
          question: v.question || null,
          keywords: splitKeywords(v.keywords),
          body: v.body,
        },
      },
      {
        onSuccess: () => {
          notifySuccess('FAQ disimpan');
          props.onOpenChange(false);
        },
        onError: (e) => {
          const fe = fieldErrors(e);
          if (fe.key) form.setError('key', { message: fe.key });
          if (fe.body) form.setError('body', { message: fe.body });
          if (Object.keys(fe).length > 0) return;
          if (e instanceof ApiError && e.status === 409)
            form.setError('key', { message: e.message });
          else notifyError('Gagal menyimpan FAQ', e);
        },
      },
    ),
  );

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={onSubmit} noValidate className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{props.faq ? 'Ubah FAQ' : 'Tambah FAQ'}</DialogTitle>
            <DialogDescription>
              Asisten memakai jawaban ini apa adanya (boleh dirangkai dengan sapaan). Tulis seperti
              Anda membalas sendiri.
            </DialogDescription>
          </DialogHeader>
          <FormField label="Judul" error={errors.key?.message} hint="mis. Lokasi, Dress code">
            <Input {...form.register('key')} />
          </FormField>
          <FormField
            label="Contoh pertanyaan kandidat"
            error={errors.question?.message}
            hint="Membantu asisten mengenali maksud, mis. “Alamat kantornya di mana kak?”"
          >
            <Input {...form.register('question')} />
          </FormField>
          <FormField
            label="Kata kunci (pisahkan dengan koma)"
            error={errors.keywords?.message}
            hint="Dipakai untuk balasan cepat tanpa LLM, mis. alamat, lokasi, maps"
          >
            <Input {...form.register('keywords')} />
          </FormField>
          <FormField
            label="Jawaban (acuan isi)"
            error={errors.body?.message}
            hint="Dengan AI aktif, asisten menulis ulang dengan kata-katanya sendiri (fakta tetap sama). Tanpa AI, teks ini dikirim apa adanya."
          >
            <Textarea rows={5} {...form.register('body')} />
          </FormField>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => props.onOpenChange(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? 'Menyimpan…' : 'Simpan'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Daftar FAQ untuk satu cakupan (bot atau global). */

/** Topik lowongan yang membuat FAQ disisihkan (lihat faqPositionTopic di core). */
const TOPIC_LABEL: Record<string, string> = {
  position: 'posisi / lowongan',
  placement: 'penempatan',
  salary: 'gaji',
  requirements: 'syarat',
  workingHours: 'jam & hari kerja',
  benefits: 'fasilitas',
  jobDescription: 'tugas',
};

export function FaqCard(props: { scope: Scope }) {
  const faq = useFaqQuery(props.scope);
  const del = useDeleteFaqMutation(props.scope);
  const [editing, setEditing] = useState<Faq | null>(null);
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState<Faq | null>(null);

  return (
    <Card className="gap-4">
      <CardHeader className="flex flex-row items-start justify-between gap-2">
        <div className="grid gap-1.5">
          <CardTitle>FAQ</CardTitle>
          <CardDescription>
            {props.scope
              ? 'Jawaban khusus bot ini. FAQ global tetap dipakai bila judulnya tidak ditimpa di sini.'
              : 'Berlaku untuk semua bot, kecuali bot punya FAQ dengan judul yang sama.'}
          </CardDescription>
        </div>
        <Button
          size="sm"
          onClick={() => {
            setEditing(null);
            setOpen(true);
          }}
        >
          <Plus /> Tambah FAQ
        </Button>
      </CardHeader>
      <CardContent>
        {faq.isPending ? (
          <LoadingState rows={3} />
        ) : faq.isError ? (
          <ErrorState error={faq.error} onRetry={() => faq.refetch()} />
        ) : faq.data.length === 0 ? (
          <EmptyState
            title="Belum ada FAQ"
            description="Tambahkan jawaban untuk pertanyaan yang sering muncul: lokasi, dress code, berkas yang dibawa, parkir, dll."
          />
        ) : (
          <ul className="divide-y">
            {faq.data.map((f) => (
              <li key={f.id} className="flex items-start gap-3 py-3">
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="flex flex-wrap items-center gap-2 font-medium">
                    {f.key}
                    {f.position_topic && (
                      <Badge
                        variant="outline"
                        className="border-amber-200 bg-amber-100 font-normal text-amber-900"
                      >
                        Diatur di form lowongan
                      </Badge>
                    )}
                  </p>
                  {f.position_topic && (
                    <p className="text-xs text-amber-900">
                      Topik "{TOPIC_LABEL[f.position_topic] ?? f.position_topic}" diambil dari tab
                      Lowongan di Jadwal & Undangan, jadi FAQ ini tidak dipakai asisten. Isi atau
                      ubah jawabannya di form lowongan.
                    </p>
                  )}
                  {f.question && <p className="text-sm text-muted-foreground">“{f.question}”</p>}
                  <p className="whitespace-pre-line text-sm">{f.body}</p>
                  {f.keywords.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {f.keywords.map((k) => (
                        <Badge key={k} variant="outline">
                          {k}
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={`Ubah FAQ ${f.key}`}
                  onClick={() => {
                    setEditing(f);
                    setOpen(true);
                  }}
                >
                  <Pencil />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={`Hapus FAQ ${f.key}`}
                  onClick={() => setDeleting(f)}
                >
                  <Trash2 />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
      <FaqDialog scope={props.scope} faq={editing} open={open} onOpenChange={setOpen} />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Hapus FAQ “${deleting?.key ?? ''}”?`}
        description="Asisten tidak akan memakai jawaban ini lagi."
        confirmLabel="Hapus"
        destructive
        pending={del.isPending}
        onConfirm={() =>
          deleting &&
          del.mutate(deleting.id, {
            onSuccess: () => {
              notifySuccess('FAQ dihapus');
              setDeleting(null);
            },
            onError: (e) => notifyError('Gagal menghapus FAQ', e),
          })
        }
      />
    </Card>
  );
}
