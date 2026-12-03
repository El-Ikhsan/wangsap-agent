import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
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
import { ApiError, fieldErrors } from '@/lib/api';
import { notifyError, notifySuccess } from '@/lib/notify';
import { ROLE_LABEL, useMeQuery, useUpdateProfileMutation } from './auth.query';
import { type ProfileValues, profileSchema } from './user.schema';

/** Edit profil sendiri: nama & email. Ganti email (identitas login) wajib password saat ini. */
export function ProfileDialog(props: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { data: me } = useMeQuery();
  const save = useUpdateProfileMutation();
  const form = useForm<ProfileValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: { name: '', email: '', current: '' },
  });
  const errors = form.formState.errors;
  const email = form.watch('email');
  const emailChanged = !!me && email.trim().toLowerCase() !== me.email;

  useEffect(() => {
    if (props.open && me) form.reset({ name: me.name, email: me.email, current: '' });
  }, [props.open, me, form]);

  const onSubmit = form.handleSubmit((v) => {
    if (!me) return;
    if (emailChanged && !v.current) {
      form.setError('current', { message: 'Wajib diisi untuk mengganti email' });
      return;
    }
    save.mutate(
      {
        ...(v.name !== me.name ? { name: v.name } : {}),
        ...(emailChanged ? { email: v.email, current_password: v.current } : {}),
      },
      {
        onSuccess: () => {
          notifySuccess('Profil disimpan');
          props.onOpenChange(false);
        },
        onError: (e) => {
          const fe = fieldErrors(e);
          if (fe.name) form.setError('name', { message: fe.name });
          if (fe.email) form.setError('email', { message: fe.email });
          if (Object.keys(fe).length > 0) return;
          if (e instanceof ApiError && e.status === 409)
            form.setError('email', { message: e.message });
          else if (e instanceof ApiError && e.status === 400)
            form.setError('current', { message: 'Password saat ini salah' });
          else notifyError('Gagal menyimpan profil', e);
        },
      },
    );
  });

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent>
        <form onSubmit={onSubmit} noValidate className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Profil saya</DialogTitle>
            <DialogDescription>
              Role: {me ? (ROLE_LABEL[me.role] ?? me.role) : '—'} (hanya admin yang bisa mengubah
              role).
            </DialogDescription>
          </DialogHeader>
          <FormField label="Nama" error={errors.name?.message}>
            <Input autoComplete="name" {...form.register('name')} />
          </FormField>
          <FormField
            label="Email (untuk login)"
            error={errors.email?.message}
            hint={emailChanged ? 'Login berikutnya memakai email baru ini.' : undefined}
          >
            <Input type="email" autoComplete="email" {...form.register('email')} />
          </FormField>
          {emailChanged && (
            <FormField label="Password saat ini" error={errors.current?.message}>
              <Input
                type="password"
                autoComplete="current-password"
                {...form.register('current')}
              />
            </FormField>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => props.onOpenChange(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={save.isPending || !form.formState.isDirty}>
              {save.isPending ? 'Menyimpan…' : 'Simpan'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
