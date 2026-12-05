const GZIP_PREFIX = 'gz:';

function toBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }

  let binary = '';

  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }

  return btoa(binary);
}

function fromBase64(encoded: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(encoded, 'base64'));
  }

  const binary = atob(encoded);
  const bytes = new Uint8Array(binary.length);

  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }

  return bytes;
}

async function readStreamBytes(stream: ReadableStream<Uint8Array>): Promise<Uint8Array> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();

    if (done) {
      break;
    }

    if (value) {
      chunks.push(value);
      total += value.length;
    }
  }

  const merged = new Uint8Array(total);
  let offset = 0;

  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.length;
  }

  return merged;
}

/** Compress a project file map into a compact string for SQLite storage. */
export async function compressFilesSnapshot(files: Record<string, unknown>): Promise<string> {
  const json = JSON.stringify(files ?? {});

  if (typeof CompressionStream === 'undefined') {
    return json;
  }

  const input = new TextEncoder().encode(json);
  const cs = new CompressionStream('gzip');
  const writer = cs.writable.getWriter();
  await writer.write(input);
  await writer.close();

  const compressed = await readStreamBytes(cs.readable);

  return `${GZIP_PREFIX}${toBase64(compressed)}`;
}

/** Decompress a stored project file snapshot back into a plain object. */
export async function decompressFilesSnapshot(stored: string): Promise<Record<string, unknown>> {
  if (!stored) {
    return {};
  }

  if (!stored.startsWith(GZIP_PREFIX)) {
    return JSON.parse(stored) as Record<string, unknown>;
  }

  if (typeof DecompressionStream === 'undefined') {
    throw new Error('DecompressionStream is unavailable in this runtime.');
  }

  const rawBytes = fromBase64(stored.slice(GZIP_PREFIX.length));
  const ds = new DecompressionStream('gzip');
  const writer = ds.writable.getWriter();
  await writer.write(Uint8Array.from(rawBytes));
  await writer.close();

  const decompressed = await readStreamBytes(ds.readable);
  const json = new TextDecoder().decode(decompressed);

  return JSON.parse(json) as Record<string, unknown>;
}
