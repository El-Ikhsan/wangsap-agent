import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router';
import { FormField } from '@/components/form-field.component';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { ApiError, api, fieldErrors, unwrap } from '@/lib/api';
import { notifyError, notifySuccess } from '@/lib/notify';
import { type ChangeOwnPasswordValues, changeOwnPasswordSchema } from './user.schema';

const EMPTY: ChangeOwnPasswordValues = { current: '', password: '', confirm: '' };

/** Ganti password sendiri (semua role). Setelah berhasil semua sesi dicabut → login ulang. */
export function ChangePasswordDialog(props: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { open } = props;
  const setOpen = props.onOpenChange;
  const qc = useQueryClient();
  const navigate = useNavigate();
  const change = useMutation({
    mutationFn: (v: ChangeOwnPasswordValues) =>
      unwrap(
        api.api.auth.password.$post({
          json: { current_password: v.current, new_password: v.password },
        }),
      ),
  });
  const form = useForm<ChangeOwnPasswordValues>({
    resolver: zodResolver(changeOwnPasswordSchema),
    defaultValues: EMPTY,
  });
  const errors = form.formState.errors;

  const onSubmit = form.handleSubmit((v) =>
    change.mutate(v, {
      onSuccess: async () => {
        notifySuccess('Password diganti. Silakan masuk lagi dengan password baru.');
        setOpen(false);
        await navigate('/login', { replace: true });
        qc.clear();
      },
      onError: (e) => {
        const fe = fieldErrors(e);
        if (fe.new_password) form.setError('password', { message: fe.new_password });
        // 400 tanpa detail field = password saat ini salah (ValidationError dari service).
        else if (e instanceof ApiError && e.status === 400)
          form.setError('current', { message: 'Password saat ini salah' });
        else notifyError('Gagal mengganti password', e);
      },
    }),
  );

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) form.reset(EMPTY);
      }}
    >
      <DialogContent>
        <form onSubmit={onSubmit} noValidate className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Ganti password</DialogTitle>
            <DialogDescription>
              Setelah diganti, Anda keluar dari semua perangkat dan perlu masuk lagi.
            </DialogDescription>
          </DialogHeader>
          <FormField label="Password saat ini" error={errors.current?.message}>
            <Input type="password" autoComplete="current-password" {...form.register('current')} />
          </FormField>
          <FormField
            label="Password baru"
            error={errors.password?.message}
            hint="Minimal 10 karakter"
          >
            <Input type="password" autoComplete="new-password" {...form.register('password')} />
          </FormField>
          <FormField label="Ulangi password baru" error={errors.confirm?.message}>
            <Input type="password" autoComplete="new-password" {...form.register('confirm')} />
          </FormField>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={change.isPending}>
              {change.isPending ? 'Menyimpan…' : 'Ganti password'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
