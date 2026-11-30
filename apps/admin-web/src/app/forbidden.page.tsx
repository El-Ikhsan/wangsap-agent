import { ShieldAlert } from 'lucide-react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';

export function ForbiddenPage() {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-3 py-16 text-center">
      <ShieldAlert className="size-10 text-muted-foreground" aria-hidden />
      <h1 className="text-xl font-semibold">403 — Tidak punya akses</h1>
      <p className="text-sm text-muted-foreground">
        Akun Anda tidak memiliki izin untuk membuka halaman ini. Hubungi admin bila Anda
        membutuhkannya.
      </p>
      <Button asChild variant="outline">
        <Link to="/">Kembali ke beranda</Link>
      </Button>
    </div>
  );
}
