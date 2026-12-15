import { zodResolver } from '@hookform/resolvers/zod';
import { holdingMessage } from '@recap/core';
import { Pencil } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { ConfirmDialog } from '@/components/confirm-dialog.component';
import { FormField } from '@/components/form-field.component';
import { TimePicker } from '@/components/time-picker.component';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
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

/** Pesan di luar jam kerja seperti yang diterima kandidat (placeholder hari sudah terisi). */
function offHoursText(v: AgentProfileApi): string {
  // Tepat jam selesai hari ini (WIB) — jam selesai sudah di luar jam kerja.
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
  const at = new Date(`${today}T${v.work_end}:00+07:00`);
  if (Number.isNaN(at.getTime())) return v.holding_off_hours;
  return holdingMessage(
    {
      enabled: v.enabled,
      senderName: v.sender_name,
      company: v.company,
      style: v.style,
      workDays: v.work_days,
      workStart: v.work_start,
      workEnd: v.work_end,
      holdingInHours: v.holding_in_hours,
      holdingOffHours: v.holding_off_hours,
    },
    at,
  );
}

/** Tampilan baca profil; mengubah isinya lewat tombol Edit. */
function ProfileView(props: { profile: AgentProfileApi }) {
  const v = props.profile;
  const days = DAYS.filter(([d]) => v.work_days.includes(d)).map(([, label]) => label);
  const rows = [
    ['Nama pengirim', v.sender_name],
    ['Nama perusahaan', v.company],
    ['Gaya bahasa', v.style],
    ['Hari kerja', days.join(', ')],
    ['Jam kerja', `${v.work_start}–${v.work_end} WIB`],
    ['Pesan tunggu (jam kerja)', v.holding_in_hours],
    ['Pesan tunggu (di luar jam kerja)', offHoursText(v)],
  ] as const;
  return (
    <dl className="divide-y">
      {rows.map(([label, value]) => (
        <div key={label} className="grid gap-1 py-3 sm:grid-cols-[12rem_1fr]">
          <dt className="text-sm text-muted-foreground">{label}</dt>
          <dd className="whitespace-pre-line text-sm">{value || '—'}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Form ubah profil; isian yang belum disimpan dibuang saat ditutup. */
function ProfileForm(props: {
  scope: Scope;
  data: ProfileResponse;
  /** Saklar sedang disimpan: tunda simpan agar `enabled` lama tidak menimpanya. */
  disabled: boolean;
  onClose: () => void;
}) {
  const save = useSaveAgentProfileMutation(props.scope);
  const reset = useResetAgentProfileMutation(props.scope ?? '');
  const form = useForm<AgentProfileValues>({
    resolver: zodResolver(agentProfileSchema),
    defaultValues: props.data.profile,
  });
  const errors = form.formState.errors;

  useEffect(() => form.setFocus('sender_name'), [form]);

  const onSubmit = form.handleSubmit((v) =>
    // `enabled` milik saklar (tersimpan sendiri), bukan form ini.
    save.mutate(
      { ...(v as AgentProfileApi), enabled: props.data.profile.enabled },
      {
        onSuccess: () => {
          notifySuccess('Profil asisten disimpan');
          props.onClose();
        },
        onError: (e) => {
          const fe = fieldErrors(e);
          for (const [k, msg] of Object.entries(fe))
            form.setError(k as keyof AgentProfileValues, { message: msg });
          if (Object.keys(fe).length === 0) notifyError('Gagal menyimpan profil', e);
        },
      },
    ),
  );

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Nama pengirim" error={errors.sender_name?.message}>
          <Input placeholder="mis. Sari" {...form.register('sender_name')} />
        </FormField>
        <FormField label="Nama perusahaan" error={errors.company?.message}>
          <Input {...form.register('company')} />
        </FormField>
      </div>
      <FormField label="Gaya bahasa" error={errors.style?.message}>
        <Textarea
          rows={2}
          placeholder="mis. sopan, santai, panggil kandidat Kak"
          {...form.register('style')}
        />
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
      <FormField label="Pesan tunggu (jam kerja)" error={errors.holding_in_hours?.message}>
        <Textarea rows={2} {...form.register('holding_in_hours')} />
      </FormField>
      <FormField
        label="Pesan tunggu (di luar jam kerja)"
        error={errors.holding_off_hours?.message}
        hint="{{hari_kerja_berikutnya}} = besok / hari Senin"
      >
        <Textarea rows={3} {...form.register('holding_off_hours')} />
      </FormField>
      <div className="flex flex-wrap justify-end gap-2">
        {props.scope && props.data.source === 'bot' && (
          <Button
            type="button"
            variant="outline"
            disabled={reset.isPending}
            onClick={() =>
              reset.mutate(undefined, {
                onSuccess: () => {
                  notifySuccess('Kembali memakai default global');
                  props.onClose();
                },
                onError: (e) => notifyError('Gagal mengatur ulang', e),
              })
            }
          >
            Pakai default global
          </Button>
        )}
        <Button type="button" variant="outline" onClick={props.onClose}>
          Batal
        </Button>
        <Button type="submit" disabled={save.isPending || props.disabled}>
          {save.isPending ? 'Menyimpan…' : 'Simpan'}
        </Button>
      </div>
    </form>
  );
}

/** Profil asisten: saklar aktif/nonaktif + isi profil (baca dulu, ubah lewat Edit). */
export function AgentProfileCard(props: { scope: Scope; data: ProfileResponse }) {
  const toggle = useSetAgentEnabledMutation(props.scope);
  const [editing, setEditing] = useState(false);
  /** Nilai saklar global yang menunggu konfirmasi (null = dialog tertutup). */
  const [confirming, setConfirming] = useState<boolean | null>(null);
  const isGlobal = props.scope === null;
  // Selama disimpan tampilkan nilai baru; gagal → otomatis kembali ke data server.
  const enabled = toggle.isPending ? toggle.variables : props.data.profile.enabled;

  /**
   * Saklar langsung tersimpan (tanpa mode edit) dan hanya mengubah `enabled`.
   * Global: ikut mengubah profil khusus semua bot, jadi dikonfirmasi dulu.
   */
  const applyToggle = (next: boolean) =>
    toggle.mutate(next, {
      onSuccess: (r) => {
        setConfirming(null);
        const what = next ? 'diaktifkan' : 'dinonaktifkan';
        notifySuccess(
          isGlobal
            ? `Asisten ${what} untuk semua bot${r.bots_updated ? ` (${r.bots_updated} profil khusus ikut diubah)` : ''}`
            : `Asisten ${what}`,
        );
      },
      onError: (e) => notifyError('Gagal mengubah status asisten', e),
    });

  return (
    <Card className="gap-4">
      <CardHeader className="flex flex-row items-start justify-between gap-2">
        <CardTitle className="flex flex-wrap items-center gap-2">
          Profil asisten
          <Badge variant="secondary">{SOURCE_LABEL[props.data.source]}</Badge>
        </CardTitle>
        {!editing && (
          <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
            <Pencil /> Edit
          </Button>
        )}
      </CardHeader>
      <CardContent className="grid gap-4">
        <div className="flex items-center gap-3">
          <Switch
            id="agent-enabled"
            checked={enabled}
            disabled={toggle.isPending}
            onCheckedChange={(next) => (isGlobal ? setConfirming(next) : applyToggle(next))}
          />
          <Label htmlFor="agent-enabled">Asisten membalas otomatis</Label>
        </div>
        {editing ? (
          <ProfileForm
            scope={props.scope}
            data={props.data}
            disabled={toggle.isPending}
            onClose={() => setEditing(false)}
          />
        ) : (
          <ProfileView profile={props.data.profile} />
        )}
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
