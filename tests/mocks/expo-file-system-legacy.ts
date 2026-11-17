const virtualFs = new Map<string, string>();

export const documentDirectory = 'file:///data/user/0/com.localagent/files/';
export const cacheDirectory = 'file:///data/user/0/com.localagent/cache/';

export const getInfoAsync = async (uri: string) => {
  const exists = virtualFs.has(uri);
  return {
    exists,
    isDirectory: false,
    size: exists ? (virtualFs.get(uri)?.length ?? 0) : 0,
    uri,
  };
};

export const makeDirectoryAsync = async () => {};

export const deleteAsync = async (uri: string, _options?: { idempotent?: boolean }) => {
  if (uri.endsWith('/')) {
    for (const key of Array.from(virtualFs.keys())) {
      if (key.startsWith(uri)) virtualFs.delete(key);
    }
  } else {
    virtualFs.delete(uri);
  }
};

export const readAsStringAsync = async (uri: string) => {
  if (!virtualFs.has(uri)) {
    throw new Error(`File not found: ${uri}`);
  }
  return virtualFs.get(uri) || '';
};

export const writeAsStringAsync = async (uri: string, content: string) => {
  virtualFs.set(uri, content);
};

export const moveAsync = async ({ from, to }: { from: string; to: string }) => {
  if (virtualFs.has(from)) {
    const val = virtualFs.get(from)!;
    virtualFs.delete(from);
    virtualFs.set(to, val);
  }
};

export const copyAsync = async ({ from, to }: { from: string; to: string }) => {
  if (virtualFs.has(from)) {
    virtualFs.set(to, virtualFs.get(from)!);
  }
};

export const __resetVirtualFs = () => {
  virtualFs.clear();
};

export default {
  documentDirectory,
  cacheDirectory,
  getInfoAsync,
  makeDirectoryAsync,
  deleteAsync,
  readAsStringAsync,
  writeAsStringAsync,
  moveAsync,
  copyAsync,
  __resetVirtualFs,
};

