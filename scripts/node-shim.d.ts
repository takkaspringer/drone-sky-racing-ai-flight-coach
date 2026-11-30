// @types/node をオフライン環境で導入できないため、export-glb.ts が使う範囲だけを宣言する
declare module 'node:fs' {
  const fs: { mkdirSync(p: string, o?: { recursive?: boolean }): void; writeFileSync(p: string, d: string | Uint8Array): void; copyFileSync(a: string, b: string): void };
  export default fs;
}
declare module 'node:path' {
  const path: { join(...p: string[]): string; resolve(...p: string[]): string };
  export default path;
}
interface Buffer extends Uint8Array { writeUInt32LE(v: number, off: number): number; write(s: string, off?: number): number; }
declare const Buffer: {
  from(a: ArrayBufferLike, off?: number, len?: number): Buffer;
  from(s: string, enc?: string): Buffer;
  alloc(n: number, fill?: number | string): Buffer;
  concat(list: Uint8Array[]): Buffer;
};
