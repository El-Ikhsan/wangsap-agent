import { useBotsQuery } from '@/channels/channels.query';
import { ErrorState } from '@/components/error-state.component';
import { LoadingState } from '@/components/loading-state.component';
import { PageHeader } from '@/components/page-header.component';
import { SettingItem } from './setting-item.component';
import { useSettingsQuery } from './settings.query';
import { SETTING_KEYS } from './settings.schema';

/** Pengaturan runtime (settings:manage). */
export function SettingsPage() {
  const settings = useSettingsQuery();
  const bots = useBotsQuery();

  return (
    <>
      <PageHeader title="Pengaturan" />
      {settings.isPending ? (
        <LoadingState rows={5} />
      ) : settings.isError ? (
        <ErrorState error={settings.error} onRetry={() => settings.refetch()} />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {SETTING_KEYS.map((key) => (
            <SettingItem key={key} settingKey={key} rows={settings.data} bots={bots.data ?? []} />
          ))}
        </div>
      )}
    </>
  );
}
