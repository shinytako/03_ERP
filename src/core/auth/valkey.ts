import Redis from "ioredis";
import { valkeyUrl } from "../env.ts";

const globalStore = globalThis as typeof globalThis & {
  erpValkey?: Redis;
};

export function valkey(): Redis {
  globalStore.erpValkey ??= new Redis(valkeyUrl(), {
    maxRetriesPerRequest: 2,
    lazyConnect: false,
  });
  return globalStore.erpValkey;
}

export async function closeValkey(): Promise<void> {
  if (globalStore.erpValkey) {
    await globalStore.erpValkey.quit();
    globalStore.erpValkey = undefined;
  }
}
