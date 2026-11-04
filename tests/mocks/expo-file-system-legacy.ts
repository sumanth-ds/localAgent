export const documentDirectory = 'file:///data/user/0/com.localagent/files/';
export const cacheDirectory = 'file:///data/user/0/com.localagent/cache/';

export const getInfoAsync = async (uri: string) => ({
  exists: false,
  isDirectory: false,
  size: 0,
  uri,
});

export const makeDirectoryAsync = async () => {};
export const deleteAsync = async () => {};
export const readAsStringAsync = async () => '';
export const writeAsStringAsync = async () => {};

export default {
  documentDirectory,
  cacheDirectory,
  getInfoAsync,
  makeDirectoryAsync,
  deleteAsync,
  readAsStringAsync,
  writeAsStringAsync,
};
