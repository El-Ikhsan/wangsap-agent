import { zodResolver } from '@hookform/resolvers/zod';
import { holdingMessage } from '@recap/core';
import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { ConfirmDialog } from '@/components/confirm-dialog.component';
import { FormField } from '@/components/form-field.component';
import { TimePicker } from '@/components/time-picker.component';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { fieldErrors } from '@/lib/api';
import { notifyError, notifySuccess } from '@/lib/notify';
import {
  type AgentProfileApi,
  type ProfileResponse,
  type Scope,
  useResetAgentProfileMutation,
  useSaveAgentProfileMutation,
  useSetAgentEnabledMutation,
} from './assistant.query';
import { type AgentProfileValues, agentProfileSchema } from './assistant.schema';

const DAYS = [
  [1, 'Sen'],
  [2, 'Sel'],
  [3, 'Rab'],
  [4, 'Kam'],
  [5, 'Jum'],
  [6, 'Sab'],
  [7, 'Min'],
] as const;

const SOURCE_LABEL = {
  bot: 'Khusus bot ini',
  global: 'Memakai default global',
  default: 'Memakai bawaan aplikasi',
} as const;

/** Contoh pesan tunggu yang akan diterima kandidat (jam kerja & di luar jam kerja). */
function HoldingPreview(props: { v: AgentProfileValues }) {
  const p = {
    enabled: props.v.enabled,
    senderName: props.v.sender_name,
    company: props.v.company,
    style: props.v.style,
    workDays: props.v.work_days,
    workStart: props.v.work_start,
    workEnd: props.v.work_end,
    holdingInHours: props.v.holding_in_hours,
    holdingOffHours: props.v.holding_off_hours,
  };
  // Acuan di luar jam kerja (dengan AI aktif, kalimatnya divariasikan): tepat jam selesai hari ini (WIB) — jam selesai sudah di luar jam kerja.
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
  const at = new Date(`${today}T${props.v.work_end || '17:00'}:00+07:00`);
  const text = Number.isNaN(at.getTime()) ? p.holdingOffHours : holdingMessage(p, at);
  return (
    <p className="rounded-md bg-muted p-3 text-sm">
      <span className="block text-xs text-muted-foreground">
        Acuan di luar jam kerja (dengan AI aktif, kalimatnya divariasikan):
      </span>
      {text}
    </p>
  );
}

/** Profil asisten: aktif/nonaktif, identitas, gaya bahasa, jam kerja, pesan tunggu. */
export function AgentProfileCard(props: { scope: Scope; data: ProfileResponse }) {
  const save = useSaveAgentProfileMutation(props.scope);
  const toggle = useSetAgentEnabledMutation(props.scope);
  /** Nilai saklar global yang menunggu konfirmasi (null = dialog tertutup). */
  const [confirming, setConfirming] = useState<boolean | null>(null);
  const isGlobal = props.scope === null;
  const reset = useResetAgentProfileMutation(props.scope ?? '');
  const form = useForm<AgentProfileValues>({
    resolver: zodResolver(agentProfileSchema),
    defaultValues: props.data.profile,
  });
  const errors = form.formState.errors;

  // Data server baru (mis. setelah saklar disimpan) tidak menimpa isian lain yang belum disimpan.
  useEffect(() => {
    form.reset(props.data.profile, { keepDirtyValues: true });
  }, [props.data.profile, form]);

  /**
   * Saklar aktif/nonaktif langsung tersimpan (tidak menunggu "Simpan profil") dan hanya mengubah
   * `enabled` — isian lain yang belum disimpan tidak ikut. Global: ikut mengubah profil khusus
   * semua bot, jadi dikonfirmasi dulu.
   */
  const applyToggle = (enabled: boolean) => {
    form.setValue('enabled', enabled);
    toggle.mutate(enabled, {
      onSuccess: (r) => {
        setConfirming(null);
        const what = enabled ? 'diaktifkan' : 'dinonaktifkan';
        notifySuccess(
          isGlobal
            ? `Asisten ${what} untuk semua bot${r.bots_updated ? ` (${r.bots_updated} profil khusus ikut diubah)` : ''}`
            : `Asisten ${what}`,
        );
      },
      onError: (e) => {
        form.setValue('enabled', !enabled);
        notifyError('Gagal mengubah status asisten', e);
      },
    });
  };
  const onToggle = (enabled: boolean) => (isGlobal ? setConfirming(enabled) : applyToggle(enabled));

  const onSubmit = form.handleSubmit((v) =>
    save.mutate(v as AgentProfileApi, {
      onSuccess: () => notifySuccess('Profil asisten disimpan'),
      onError: (e) => {
        const fe = fieldErrors(e);
        for (const [k, msg] of Object.entries(fe))
          form.setError(k as keyof AgentProfileValues, { message: msg });
        if (Object.keys(fe).length === 0) notifyError('Gagal menyimpan profil', e);
      },
    }),
  );

  return (
    <Card className="gap-4">
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          Profil asisten
          <Badge variant="secondary">{SOURCE_LABEL[props.data.source]}</Badge>
        </CardTitle>
        <CardDescription>
          Asisten menjawab kandidat hanya dari FAQ & data jadwal. Pertanyaan lain dijawab dengan
          pesan tunggu lalu diteruskan ke recruiter. Jam kerja dalam WIB.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} noValidate className="grid gap-4">
          <div className="flex items-center gap-3">
            <Controller
              control={form.control}
              name="enabled"
              render={({ field }) => (
                <Switch
                  id="agent-enabled"
                  checked={field.value}
                  disabled={toggle.isPending}
                  onCheckedChange={onToggle}
                />
              )}
            />
            <div className="grid gap-0.5">
              <Label htmlFor="agent-enabled">Asisten membalas otomatis</Label>
              <span className="text-xs text-muted-foreground">
                {isGlobal
                  ? 'Langsung tersimpan dan berlaku untuk semua bot, termasuk yang berprofil khusus.'
                  : 'Langsung tersimpan, hanya untuk bot ini.'}
              </span>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Nama pengirim" error={errors.sender_name?.message} hint="mis. Sari">
              <Input {...form.register('sender_name')} />
            </FormField>
            <FormField label="Nama perusahaan" error={errors.company?.message}>
              <Input {...form.register('company')} />
            </FormField>
          </div>
          <FormField
            label="Gaya bahasa"
            error={errors.style?.message}
            hint="Bebas, mis. sopan, santai. Asisten hanya memakai panggilan (Kak, Mas/Mbak, …) bila ditulis di sini, mis. “panggil kandidat Kak”; tanpa itu tidak memakai panggilan."
          >
            <Textarea rows={2} {...form.register('style')} />
          </FormField>
          <fieldset className="grid gap-2">
            <legend className="mb-1 text-sm font-medium">Hari kerja</legend>
            <Controller
              control={form.control}
              name="work_days"
              render={({ field }) => (
                <div className="flex flex-wrap gap-2">
                  {DAYS.map(([d, label]) => {
                    const on = field.value.includes(d);
                    return (
                      <Button
                        key={d}
                        type="button"
                        size="sm"
                        variant={on ? 'default' : 'outline'}
                        aria-pressed={on}
                        onClick={() =>
                          field.onChange(
                            on
                              ? field.value.filter((x) => x !== d)
                              : [...field.value, d].sort((a, b) => a - b),
                          )
                        }
                      >
                        {label}
                      </Button>
                    );
                  })}
                </div>
              )}
            />
          </fieldset>
          <div className="grid grid-cols-2 gap-4">
            <FormField label="Jam mulai" error={errors.work_start?.message}>
              {(ctl) => (
                <Controller
                  control={form.control}
                  name="work_start"
                  render={({ field }) => (
                    <TimePicker {...ctl} value={field.value} onChange={field.onChange} />
                  )}
                />
              )}
            </FormField>
            <FormField label="Jam selesai" error={errors.work_end?.message}>
              {(ctl) => (
                <Controller
                  control={form.control}
                  name="work_end"
                  render={({ field }) => (
                    <TimePicker {...ctl} value={field.value} onChange={field.onChange} />
                  )}
                />
              )}
            </FormField>
          </div>
          <FormField
            label="Pesan tunggu (jam kerja)"
            error={errors.holding_in_hours?.message}
            hint="Acuan isi pesan saat pertanyaan perlu dicek recruiter (sekali per eskalasi). Dengan AI aktif, kalimatnya divariasikan."
          >
            <Textarea rows={2} {...form.register('holding_in_hours')} />
          </FormField>
          <FormField
            label="Pesan tunggu (di luar jam kerja)"
            error={errors.holding_off_hours?.message}
            hint="{{hari_kerja_berikutnya}} diganti otomatis: “nanti pagi”, “besok”, atau “hari Senin”."
          >
            <Textarea rows={3} {...form.register('holding_off_hours')} />
          </FormField>
          <HoldingPreview v={form.watch()} />
          <div className="flex flex-wrap justify-end gap-2">
            {props.scope && props.data.source === 'bot' && (
              <Button
                type="button"
                variant="outline"
                disabled={reset.isPending}
                onClick={() =>
                  reset.mutate(undefined, {
                    onSuccess: () => notifySuccess('Kembali memakai default global'),
                    onError: (e) => notifyError('Gagal mengatur ulang', e),
                  })
                }
              >
                Pakai default global
              </Button>
            )}
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? 'Menyimpan…' : 'Simpan profil'}
            </Button>
          </div>
        </form>
      </CardContent>
      <ConfirmDialog
        open={confirming !== null}
        onOpenChange={(o) => !o && setConfirming(null)}
        title={`${confirming ? 'Aktifkan' : 'Nonaktifkan'} asisten untuk semua bot?`}
        description={
          <>
            <p>
              {confirming
                ? 'Asisten akan membalas kandidat otomatis di semua bot.'
                : 'Asisten berhenti membalas kandidat di semua bot; pertanyaan tetap diteruskan ke recruiter.'}
            </p>
            {props.data.bot_overrides > 0 && (
              <p>
                {props.data.bot_overrides} bot dengan profil khusus juga ikut{' '}
                {confirming ? 'diaktifkan' : 'dinonaktifkan'}. Isian lain di profil khusus tidak
                berubah.
              </p>
            )}
          </>
        }
        confirmLabel={confirming ? 'Aktifkan' : 'Nonaktifkan'}
        destructive={confirming === false}
        pending={toggle.isPending}
        onConfirm={() => confirming !== null && applyToggle(confirming)}
      />
    </Card>
  );
}
