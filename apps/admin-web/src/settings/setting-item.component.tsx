import { useEffect, useId, useState } from 'react';
import type { Bot } from '@/channels/channels.query';
import { ConfirmDialog } from '@/components/confirm-dialog.component';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { notifyError, notifySuccess } from '@/lib/notify';
import { useSaveSettingMutation } from './settings.query';
import { fallbackOf, numberSchema, SETTING_META } from './settings.schema';

/** Satu nilai (global atau override bot) beserta kontrol & penyimpanannya. */
function SettingControl(props: {
  settingKey: string;
  value: unknown;
  botId?: string | undefined;
  label: string;
}) {
  const meta = SETTING_META[props.settingKey];
  const save = useSaveSettingMutation();
  const id = useId();
  const [confirm, setConfirm] = useState(false);
  const [draft, setDraft] = useState(String(props.value));
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setDraft(String(props.value)), [props.value]);
  if (!meta) return null;

  const persist = (value: boolean | number, after?: () => void) =>
    save.mutate(
      { key: props.settingKey, value, botId: props.botId },
      {
        onSuccess: () => {
          notifySuccess('Pengaturan disimpan. Berlaku dalam ±10 detik.');
          after?.();
        },
        onError: (e) => notifyError('Gagal menyimpan pengaturan', e),
      },
    );

  if (meta.kind === 'boolean') {
    const checked = props.value === true;
    return (
      <div className="flex items-center justify-between gap-3">
        <Label htmlFor={id} className="font-normal">
          {props.label}
        </Label>
        <Switch
          id={id}
          checked={checked}
          disabled={save.isPending}
          onCheckedChange={(on) => {
            if (on && meta.confirmEnable) setConfirm(true);
            else persist(on);
          }}
        />
        {meta.confirmEnable && (
          <ConfirmDialog
            open={confirm}
            onOpenChange={setConfirm}
            title={`Aktifkan ${meta.label}?`}
            description={<p>{meta.confirmEnable}</p>}
            confirmLabel="Ya, aktifkan"
            pending={save.isPending}
            onConfirm={() => persist(true, () => setConfirm(false))}
          />
        )}
      </div>
    );
  }

  const submit = () => {
    const r = numberSchema(props.settingKey).safeParse(draft);
    if (!r.success) {
      setError(r.error.issues[0]?.message ?? 'Nilai tidak valid');
      return;
    }
    setError(null);
    persist(r.data);
  };
  return (
    <form
      className="grid gap-1.5"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      noValidate
    >
      <Label htmlFor={id} className="font-normal">
        {props.label}
      </Label>
      <div className="flex items-center gap-2">
        <Input
          id={id}
          type="number"
          inputMode="decimal"
          className="w-32"
          min={meta.min}
          max={meta.max}
          step={meta.step}
          value={draft}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-err` : `${id}-range`}
          onChange={(e) => setDraft(e.target.value)}
        />
        {meta.unit && <span className="text-sm text-muted-foreground">{meta.unit}</span>}
        <Button
          type="submit"
          size="sm"
          variant="outline"
          disabled={save.isPending || draft === String(props.value)}
        >
          Simpan
        </Button>
      </div>
      {error ? (
        <p id={`${id}-err`} role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : (
        <p id={`${id}-range`} className="text-xs text-muted-foreground">
          Rentang {meta.min}–{meta.max}
        </p>
      )}
    </form>
  );
}

/** Kartu satu kunci: nilai global + override per bot. */
export function SettingItem(props: {
  settingKey: string;
  rows: { key: string; bot_id: string | null; value: unknown }[];
  bots: Bot[];
}) {
  const meta = SETTING_META[props.settingKey];
  const [adding, setAdding] = useState<string>('');
  if (!meta) return null;
  const global = props.rows.find((r) => r.key === props.settingKey && r.bot_id === null);
  const overrides = props.rows.filter((r) => r.key === props.settingKey && r.bot_id !== null);
  const globalValue = global ? global.value : fallbackOf(props.settingKey);
  const botName = (id: string) => props.bots.find((b) => b.id === id)?.name ?? 'Bot tidak dikenal';
  const available = props.bots.filter((b) => !overrides.some((o) => o.bot_id === b.id));

  return (
    <Card className="gap-4">
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          {meta.label}
          {!global && (
            <Badge variant="secondary" className="font-normal">
              nilai bawaan
            </Badge>
          )}
        </CardTitle>
        <CardDescription>{meta.help}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <SettingControl
          settingKey={props.settingKey}
          value={globalValue}
          label="Global (semua bot)"
        />
        {overrides.map((o) => (
          <div key={o.bot_id} className="border-l-2 border-amber-300 pl-3">
            <SettingControl
              settingKey={props.settingKey}
              value={o.value}
              botId={o.bot_id ?? undefined}
              label={`Khusus ${botName(o.bot_id ?? '')}`}
            />
          </div>
        ))}
        {available.length > 0 && (
          <div className="flex flex-wrap items-end gap-2">
            <div className="grid gap-1.5">
              <Label htmlFor={`add-${props.settingKey}`} className="text-xs text-muted-foreground">
                Timpa untuk bot tertentu
              </Label>
              <Select value={adding} onValueChange={setAdding}>
                <SelectTrigger id={`add-${props.settingKey}`} size="sm" className="w-48">
                  <SelectValue placeholder="Pilih bot" />
                </SelectTrigger>
                <SelectContent>
                  {available.map((b) => (
                    <SelectItem key={b.id} value={b.id}>
                      {b.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {adding && (
              <div className="w-full border-l-2 border-amber-300 pl-3">
                <SettingControl
                  key={adding}
                  settingKey={props.settingKey}
                  value={globalValue}
                  botId={adding}
                  label={`Khusus ${botName(adding)} (baru)`}
                />
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
