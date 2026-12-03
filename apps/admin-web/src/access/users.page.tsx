import { zodResolver } from '@hookform/resolvers/zod';
import { ROLES, type Role } from '@recap/core';
import { KeyRound, LogOut, Pencil, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { ConfirmDialog } from '@/components/confirm-dialog.component';
import { EmptyState } from '@/components/empty-state.component';
import { ErrorState } from '@/components/error-state.component';
import { FormField } from '@/components/form-field.component';
import { LoadingState } from '@/components/loading-state.component';
import { PageHeader } from '@/components/page-header.component';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ApiError, fieldErrors } from '@/lib/api';
import { notifyError, notifySuccess } from '@/lib/notify';
import { ROLE_LABEL, useMeQuery } from './auth.query';
import {
  type CreateUserValues,
  createUserSchema,
  type EditUserValues,
  editUserSchema,
  type SetPasswordValues,
  setPasswordSchema,
} from './user.schema';
import {
  type User,
  useCreateUserMutation,
  useRevokeSessionsMutation,
  useSetUserPasswordMutation,
  useUpdateUserMutation,
  useUsersQuery,
} from './users.query';

const ROLE_HELP: Record<Role, string> = {
  admin: 'Semua bot, pengguna, nomor & pengaturan',
  recruiter: 'Hanya bot miliknya',
  supervisor: 'Lihat rekap & kesehatan nomor (semua bot)',
};

function RoleSelect(props: {
  value: Role;
  onChange: (r: Role) => void;
  id?: string;
  disabled?: boolean;
  'aria-label'?: string;
}) {
  return (
    <Select
      value={props.value}
      onValueChange={(v) => props.onChange(v as Role)}
      {...(props.disabled !== undefined ? { disabled: props.disabled } : {})}
    >
      <SelectTrigger
        className="w-full sm:w-40"
        {...(props.id ? { id: props.id } : {})}
        {...(props['aria-label'] ? { 'aria-label': props['aria-label'] } : {})}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {ROLES.map((r) => (
          <SelectItem key={r} value={r}>
            {ROLE_LABEL[r] ?? r}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

const EMPTY: CreateUserValues = { name: '', email: '', role: 'recruiter', password: '' };

function CreateUserDialog() {
  const [open, setOpen] = useState(false);
  const create = useCreateUserMutation();
  const form = useForm<CreateUserValues>({
    resolver: zodResolver(createUserSchema),
    defaultValues: EMPTY,
  });
  const errors = form.formState.errors;
  const role = form.watch('role');

  const onSubmit = form.handleSubmit((v) =>
    create.mutate(
      {
        name: v.name,
        email: v.email,
        role: v.role,
        ...(v.password ? { password: v.password } : {}),
      },
      {
        onSuccess: () => {
          notifySuccess(`Pengguna ${v.name} ditambahkan`);
          form.reset(EMPTY);
          setOpen(false);
        },
        onError: (e) => {
          const fe = fieldErrors(e);
          for (const k of ['name', 'email', 'password'] as const)
            if (fe[k]) form.setError(k, { message: fe[k] });
          if (Object.keys(fe).length === 0) notifyError('Gagal menambah pengguna', e);
        },
      },
    ),
  );

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <UserPlus /> Tambah pengguna
        </Button>
      </DialogTrigger>
      <DialogContent>
        <form onSubmit={onSubmit} noValidate className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Tambah pengguna</DialogTitle>
            <DialogDescription>
              Pengguna login ke Admin UI dengan email & password ini.
            </DialogDescription>
          </DialogHeader>
          <FormField label="Nama" error={errors.name?.message}>
            <Input autoComplete="off" {...form.register('name')} />
          </FormField>
          <FormField label="Email" error={errors.email?.message}>
            <Input type="email" autoComplete="off" {...form.register('email')} />
          </FormField>
          <FormField label="Role" hint={ROLE_HELP[role]}>
            {(ctl) => (
              <Controller
                control={form.control}
                name="role"
                render={({ field }) => (
                  <RoleSelect value={field.value} onChange={field.onChange} id={ctl.id} />
                )}
              />
            )}
          </FormField>
          <FormField
            label="Password awal (opsional)"
            error={errors.password?.message}
            hint="Minimal 10 karakter. Kosongkan bila ingin mengatur nanti."
          >
            <Input type="password" autoComplete="new-password" {...form.register('password')} />
          </FormField>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={create.isPending}>
              {create.isPending ? 'Menyimpan…' : 'Simpan'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function SetPasswordDialog(props: { user: User }) {
  const [open, setOpen] = useState(false);
  const save = useSetUserPasswordMutation();
  const form = useForm<SetPasswordValues>({
    resolver: zodResolver(setPasswordSchema),
    defaultValues: { password: '', confirm: '' },
  });
  const errors = form.formState.errors;
  const onSubmit = form.handleSubmit((v) =>
    save.mutate(
      { id: props.user.id, password: v.password },
      {
        onSuccess: () => {
          notifySuccess(`Password ${props.user.name} diatur; sesi lamanya dikeluarkan`);
          form.reset();
          setOpen(false);
        },
        onError: (e) => notifyError('Gagal mengatur password', e),
      },
    ),
  );
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <KeyRound /> {props.user.has_password ? 'Reset password' : 'Atur password'}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <form onSubmit={onSubmit} noValidate className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Password untuk {props.user.name}</DialogTitle>
            <DialogDescription>
              Sampaikan password ini ke pengguna lewat jalur aman. Semua sesi login lamanya akan
              dikeluarkan.
            </DialogDescription>
          </DialogHeader>
          <FormField label="Password baru" error={errors.password?.message}>
            <Input type="password" autoComplete="new-password" {...form.register('password')} />
          </FormField>
          <FormField label="Ulangi password" error={errors.confirm?.message}>
            <Input type="password" autoComplete="new-password" {...form.register('confirm')} />
          </FormField>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? 'Menyimpan…' : 'Simpan password'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function EditUserDialog(props: { user: User }) {
  const [open, setOpen] = useState(false);
  const update = useUpdateUserMutation();
  const form = useForm<EditUserValues>({
    resolver: zodResolver(editUserSchema),
    defaultValues: { name: props.user.name, email: props.user.email },
  });
  const errors = form.formState.errors;
  const onSubmit = form.handleSubmit((v) =>
    update.mutate(
      {
        id: props.user.id,
        ...(v.name !== props.user.name ? { name: v.name } : {}),
        ...(v.email.toLowerCase() !== props.user.email ? { email: v.email } : {}),
      },
      {
        onSuccess: () => {
          notifySuccess(`Data ${v.name} disimpan`);
          setOpen(false);
        },
        onError: (e) => {
          const fe = fieldErrors(e);
          if (fe.name) form.setError('name', { message: fe.name });
          if (fe.email) form.setError('email', { message: fe.email });
          if (e instanceof ApiError && e.status === 409)
            form.setError('email', { message: e.message });
          else if (Object.keys(fe).length === 0) notifyError('Gagal menyimpan pengguna', e);
        },
      },
    ),
  );
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) form.reset({ name: props.user.name, email: props.user.email });
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" aria-label={`Edit ${props.user.name}`}>
          <Pencil /> Edit
        </Button>
      </DialogTrigger>
      <DialogContent>
        <form onSubmit={onSubmit} noValidate className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Edit pengguna</DialogTitle>
            <DialogDescription>
              Email dipakai untuk login. Bila diganti, beri tahu pengguna email barunya.
            </DialogDescription>
          </DialogHeader>
          <FormField label="Nama" error={errors.name?.message}>
            <Input autoComplete="off" {...form.register('name')} />
          </FormField>
          <FormField label="Email" error={errors.email?.message}>
            <Input type="email" autoComplete="off" {...form.register('email')} />
          </FormField>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={update.isPending || !form.formState.isDirty}>
              {update.isPending ? 'Menyimpan…' : 'Simpan'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function UserRow(props: { user: User; isSelf: boolean }) {
  const u = props.user;
  const update = useUpdateUserMutation();
  const revoke = useRevokeSessionsMutation();
  const [confirmRevoke, setConfirmRevoke] = useState(false);

  return (
    <li>
      <Card className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 font-medium">
            {u.name}
            {props.isSelf && <Badge variant="secondary">Anda</Badge>}
            {!u.has_password && (
              <Badge variant="outline" className="border-amber-300 text-amber-900">
                belum bisa login
              </Badge>
            )}
          </p>
          <p className="truncate text-sm text-muted-foreground">{u.email}</p>
        </div>
        <RoleSelect
          value={u.role}
          aria-label={`Role ${u.name}`}
          disabled={update.isPending}
          onChange={(role) =>
            update.mutate(
              { id: u.id, role },
              {
                onSuccess: () => notifySuccess(`Role ${u.name} → ${ROLE_LABEL[role] ?? role}`),
                onError: (e) => notifyError('Gagal mengubah role', e),
              },
            )
          }
        />
        <div className="flex flex-wrap gap-2">
          <EditUserDialog user={u} />
          <SetPasswordDialog user={u} />
          {!props.isSelf && (
            <Button variant="outline" size="sm" onClick={() => setConfirmRevoke(true)}>
              <LogOut /> Keluarkan sesi
            </Button>
          )}
        </div>
        <ConfirmDialog
          open={confirmRevoke}
          onOpenChange={setConfirmRevoke}
          title={`Keluarkan semua sesi ${u.name}?`}
          description={
            <p>Pengguna harus login ulang di semua perangkat. Password tidak berubah.</p>
          }
          confirmLabel="Ya, keluarkan"
          pending={revoke.isPending}
          onConfirm={() =>
            revoke.mutate(u.id, {
              onSuccess: (r) => {
                notifySuccess(`${r.revoked_sessions} sesi dikeluarkan`);
                setConfirmRevoke(false);
              },
              onError: (e) => notifyError('Gagal mengeluarkan sesi', e),
            })
          }
        />
      </Card>
    </li>
  );
}

/** Pengguna Admin UI (users:manage). */
export function UsersPage() {
  const users = useUsersQuery();
  const { data: me } = useMeQuery();
  return (
    <>
      <PageHeader
        title="Pengguna"
        description="Akun login Admin UI: recruiter, supervisor, dan admin."
        actions={<CreateUserDialog />}
      />
      {users.isPending ? (
        <LoadingState rows={4} />
      ) : users.isError ? (
        <ErrorState error={users.error} onRetry={() => users.refetch()} />
      ) : users.data.length === 0 ? (
        <EmptyState title="Belum ada pengguna" description="Tambah pengguna pertama." />
      ) : (
        <ul className="grid gap-3" aria-label="Daftar pengguna">
          {users.data.map((u) => (
            <UserRow key={u.id} user={u} isSelf={u.id === me?.recruiter_id} />
          ))}
        </ul>
      )}
    </>
  );
}
