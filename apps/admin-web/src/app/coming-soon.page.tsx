import { PageHeader } from '@/components/page-header.component';

/** Sementara (Fase 1): halaman yang dibangun di fase berikutnya. */
export function ComingSoonPage(props: { title: string }) {
  return <PageHeader title={props.title} description="Halaman ini sedang dibangun." />;
}
