import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  define: {
    __DEV__: true,
  },
  test: {
    environment: 'node',
    setupFiles: ['./tests/mocks/setup.ts'],
    testTimeout: 30000,
    alias: {
      '@': path.resolve(__dirname, './src'),
      'react-native': path.resolve(__dirname, './tests/mocks/react-native.ts'),
      'expo-file-system/legacy': path.resolve(__dirname, './tests/mocks/expo-file-system-legacy.ts'),
      'expo-file-system': path.resolve(__dirname, './tests/mocks/expo-file-system.ts'),
    },
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      include: ['src/engine/ai/**/*.ts'],
      exclude: [
        'node_modules/',
        'tests/',
        '**/*.test.ts',
        '**/*.spec.ts',
      ],
    },
    include: ['tests/engine/ai/BackendDownloadManager.test.ts'],
    exclude: ['node_modules', 'dist', '.idea', '.git', '.cache'],
    reporters: ['verbose'],
    mockReset: true,
    restoreMocks: true,
    clearMocks: true,
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      'react-native': path.resolve(__dirname, './tests/mocks/react-native.ts'),
      'expo-file-system/legacy': path.resolve(__dirname, './tests/mocks/expo-file-system-legacy.ts'),
      'expo-file-system': path.resolve(__dirname, './tests/mocks/expo-file-system.ts'),
    },
  },
});
