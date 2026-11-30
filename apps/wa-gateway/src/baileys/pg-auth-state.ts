import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import type { Repositories } from '@recap/db';
import {
  type AuthenticationState,
  BufferJSON,
  initAuthCreds,
  proto,
  type SignalDataTypeMap,
} from 'baileys';

/**
 * Auth state Baileys disimpan di Postgres (terenkripsi AES-256-GCM),
 * pengganti useMultiFileAuthState yang tidak disarankan untuk production.
 * Ikut ter-backup bersama database.
 */
export async function usePgAuthState(
  store: Repositories['waAuth'],
  waAccountId: string,
  key: Buffer,
) {
  const encrypt = (plain: string) => {
    const iv = randomBytes(12);
    const c = createCipheriv('aes-256-gcm', key, iv);
    const data = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
    return Buffer.concat([iv, c.getAuthTag(), data]);
  };
  const decrypt = (blob: Buffer) => {
    const d = createDecipheriv('aes-256-gcm', key, blob.subarray(0, 12));
    d.setAuthTag(blob.subarray(12, 28));
    return Buffer.concat([d.update(blob.subarray(28)), d.final()]).toString('utf8');
  };

  const read = async (k: string) => {
    const blob = await store.get(waAccountId, k);
    return blob ? JSON.parse(decrypt(blob), BufferJSON.reviver) : null;
  };
  const write = (k: string, value: unknown) =>
    store.put(waAccountId, k, encrypt(JSON.stringify(value, BufferJSON.replacer)));
  const remove = (k: string) => store.delete(waAccountId, k);

  const creds = (await read('creds')) ?? initAuthCreds();

  const state: AuthenticationState = {
    creds,
    keys: {
      get: async (type, ids) => {
        const out: { [id: string]: SignalDataTypeMap[typeof type] } = {};
        await Promise.all(
          ids.map(async (id) => {
            let value = await read(`${type}-${id}`);
            if (type === 'app-state-sync-key' && value) {
              value = proto.Message.AppStateSyncKeyData.fromObject(value);
            }
            if (value) out[id] = value;
          }),
        );
        return out;
      },
      set: async (data) => {
        const tasks: Promise<void>[] = [];
        for (const category of Object.keys(data) as (keyof SignalDataTypeMap)[]) {
          for (const id of Object.keys(data[category] ?? {})) {
            const value = data[category]?.[id];
            const k = `${category}-${id}`;
            tasks.push(value ? write(k, value) : remove(k));
          }
        }
        await Promise.all(tasks);
      },
    },
  };

  return { state, saveCreds: () => write('creds', state.creds) };
}
