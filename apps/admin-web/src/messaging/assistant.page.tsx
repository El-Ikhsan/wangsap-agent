import { useState } from 'react';
import { usePermission } from '@/access/auth.query';
import { useBotsQuery } from '@/channels/channels.query';
import { EmptyState } from '@/components/empty-state.component';
import { ErrorState } from '@/components/error-state.component';
import { LoadingState } from '@/components/loading-state.component';
import { PageHeader } from '@/components/page-header.component';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { AgentProfileCard } from './agent-profile-card.component';
import { type Scope, useAgentProfileQuery } from './assistant.query';
import { FaqCard } from './faq-card.component';

const GLOBAL = '__global__';

function ScopeContent(props: { scope: Scope }) {
  const profile = useAgentProfileQuery(props.scope);
  return (
    <div className="grid items-start gap-4 xl:grid-cols-2">
      {profile.isPending ? (
        <LoadingState rows={6} />
      ) : profile.isError ? (
        <ErrorState error={profile.error} onRetry={() => profile.refetch()} />
      ) : (
        <AgentProfileCard scope={props.scope} data={profile.data} />
      )}
      <FaqCard scope={props.scope} />
    </div>
  );
}

/**
 * Asisten WhatsApp: profil (jam kerja, gaya, pesan tunggu) & FAQ.
 * Admin bisa mengatur default global + semua bot; recruiter hanya botnya sendiri.
 */
export function AssistantPage() {
  const isAdmin = usePermission('settings:manage');
  const bots = useBotsQuery();
  const [picked, setPicked] = useState<string | null>(null);

  if (bots.isPending) return <LoadingState rows={6} />;
  if (bots.isError) return <ErrorState error={bots.error} onRetry={() => bots.refetch()} />;

  const first = bots.data[0]?.id ?? null;
  const value = picked ?? (isAdmin ? GLOBAL : first);
  if (!value)
    return (
      <>
        <PageHeader title="Asisten" />
        <EmptyState
          title="Belum punya bot WhatsApp"
          description="Minta admin membuatkan bot untuk akun Anda di menu Nomor WhatsApp."
        />
      </>
    );
  const scope: Scope = value === GLOBAL ? null : value;

  return (
    <>
      <PageHeader
        title="Asisten"
        actions={
          (isAdmin || bots.data.length > 1) && (
            <Select value={value} onValueChange={setPicked}>
              <SelectTrigger className="w-64" aria-label="Pilih bot">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {isAdmin && <SelectItem value={GLOBAL}>Default global (semua bot)</SelectItem>}
                {bots.data.map((b) => (
                  <SelectItem key={b.id} value={b.id}>
                    {b.name} — {b.owner_name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )
        }
      />
      <ScopeContent key={value} scope={scope} />
    </>
  );
}
