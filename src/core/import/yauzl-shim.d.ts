declare module "yauzl" {
  import type { EventEmitter } from "node:events";
  import type { Readable } from "node:stream";

  export type Entry = {
    fileName: string;
    compressedSize: number;
    uncompressedSize: number;
  };

  export type ZipFile = EventEmitter & {
    readEntry(): void;
    close(): void;
    off(event: string, listener: (...args: never[]) => void): this;
    openReadStream(
      entry: Entry,
      callback: (error: Error | null, stream?: Readable) => void,
    ): void;
  };

  export function fromBuffer(
    buffer: Buffer,
    options: { lazyEntries: boolean; validateEntrySizes?: boolean },
    callback: (error: Error | null, zipfile?: ZipFile) => void,
  ): void;
}
