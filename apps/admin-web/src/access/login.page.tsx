import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { LogIn } from 'lucide-react';
import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate, useSearchParams } from 'react-router';
import { FormField } from '@/components/form-field.component';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { ApiError, errorMessage } from '@/lib/api';
import { useLoginMutation } from './auth.query';
import { type LoginValues, loginSchema } from './login.schema';

/** Hanya path internal yang boleh dipakai sebagai tujuan setelah login (cegah open redirect). */
export const safeNext = (next: string | null) =>
  next?.startsWith('/') && !next.startsWith('//') && !next.startsWith('/login') ? next : '/';

const loginError = (e: unknown) => {
  if (e instanceof ApiError && e.status === 401) return 'Email atau password salah';
  return errorMessage(e);
};

export function LoginPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const login = useLoginMutation();
  const qc = useQueryClient();
  // Halaman login = tidak ada sesi: buang semua data milik sesi sebelumnya (logout / 401).
  useEffect(() => {
    qc.clear();
  }, [qc]);
  const form = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = form.handleSubmit((values) =>
    login.mutate(values, {
      onSuccess: () => navigate(safeNext(params.get('next')), { replace: true }),
    }),
  );

  return (
    <main className="flex min-h-svh items-center justify-center bg-muted/40 p-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle className="text-lg">Recruiter Recap</CardTitle>
          <CardDescription>Masuk dengan akun recruiter Anda.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={onSubmit} className="grid gap-4" noValidate>
            <FormField label="Email" error={form.formState.errors.email?.message}>
              <Input type="email" autoComplete="username" {...form.register('email')} />
            </FormField>
            <FormField label="Password" error={form.formState.errors.password?.message}>
              <Input
                type="password"
                autoComplete="current-password"
                {...form.register('password')}
              />
            </FormField>
            {login.isError && (
              <p role="alert" className="rounded-md bg-red-50 p-2 text-sm text-red-900">
                {loginError(login.error)}
              </p>
            )}
            <Button type="submit" disabled={login.isPending} className="w-full">
              <LogIn /> {login.isPending ? 'Memproses…' : 'Masuk'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
  );
}
