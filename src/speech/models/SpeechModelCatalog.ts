/**
 * A single file entry that is part of a speech model distribution.
 */
export type SpeechModelFile = {
  /** Filename relative to the model directory (e.g. `'encoder.int8.onnx'`). */
  name: string;
  /** Absolute CDN URL used to download the file. */
  url: string;
  /** Expected file size in bytes (used for progress reporting and storage checks). */
  sizeBytes: number;
  /** SHA-256 checksum hex string used for integrity verification. */
  sha256: string;
};

/**
 * Device-compatibility constraints for a particular model variant.
 */
export type SpeechModelCompatibility = {
  /** Minimum Android API level required to run the model. */
  minimumAndroidApi: number;
  /** CPU ABIs that the native runtime supports for this model. */
  supportedAbis: string[];
  /** Minimum total device RAM in megabytes. */
  minimumRamMb: number;
  /** Recommended RAM for comfortable inference (informational). */
  recommendedRamMb: number;
};

/**
 * ONNX Runtime configuration hints for a model variant.
 */
export type SpeechModelRuntime = {
  /** Preferred execution provider (`'cpu'`, `'nnapi'`, `'qnn'`). */
  provider: 'cpu' | 'nnapi' | 'qnn';
  /** Default number of intra-op threads to use. */
  defaultThreads: number;
};

/**
 * Full manifest describing a single downloadable / installable speech model.
 */
export type SpeechModelManifest = {
  /** Unique, stable identifier (e.g. `'sherpa-zipformer-en-20m-int8'`). */
  id: string;
  /** Human-readable display name shown in the UI. */
  displayName: string;
  /** BCP-47 language tags this model supports. */
  languages: string[];
  /** Model architecture family (`'zipformer2'`, `'paraformer'`, etc.). */
  architecture: string;
  /** Whether the model performs streaming or offline (batch) recognition. */
  recognitionMode: 'streaming' | 'offline';
  /** Quantisation type applied to the model weights. */
  quantization: 'int8' | 'int16' | 'fp16' | 'fp32' | 'none';
  /** Ordered list of files that must be downloaded. */
  files: SpeechModelFile[];
  /** Hardware compatibility constraints. */
  compatibility: SpeechModelCompatibility;
  /** Runtime configuration hints. */
  runtime: SpeechModelRuntime;
  /** Semantic version string (e.g. `'1.0.0'`). */
  version?: string;
};

// ─── Bundled seed catalog ────────────────────────────────────────────────────

/**
 * Minimal bundled catalog used as a fallback when the CDN is unreachable.
 * Production builds should extend or replace this via `SpeechModelCatalog.load()`.
 */
const SEED_CATALOG: SpeechModelManifest[] = [
  {
    id: 'sherpa-zipformer-en-20m-int8',
    displayName: 'English — Zipformer 20M (INT8)',
    languages: ['en-US', 'en-IN', 'en-GB'],
    architecture: 'zipformer2',
    recognitionMode: 'streaming',
    quantization: 'int8',
    version: '1.0.0',
    files: [
      {
        name: 'encoder.int8.onnx',
        url: 'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-streaming-zipformer-en-20M-2023-02-17/encoder.int8.onnx',
        sizeBytes: 12_000_000,
        sha256: '9f2c668b5a03e1e69b3aa5be247b92bbd2983c74906f236e761c6b3fcf502570',
      },
      {
        name: 'decoder.int8.onnx',
        url: 'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-streaming-zipformer-en-20M-2023-02-17/decoder.int8.onnx',
        sizeBytes: 2_000_000,
        sha256: 'e5b722d713c72199b51ad88ce2a129ef66a4ea1110a30b779149021e1a533ad3',
      },
      {
        name: 'joiner.int8.onnx',
        url: 'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-streaming-zipformer-en-20M-2023-02-17/joiner.int8.onnx',
        sizeBytes: 1_000_000,
        sha256: 'cb334f6ba5d9efbcf66da3c3ea2d3ba45c11f77d33b5840d4f20ecbfbe104b28',
      },
      {
        name: 'tokens.txt',
        url: 'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-streaming-zipformer-en-20M-2023-02-17/tokens.txt',
        sizeBytes: 50_000,
        sha256: '3a479ff7dc53051aa1cd53fecbaec8a1d47913cf6289b71a2fc377759ad76ef9',
      },
    ],
    compatibility: {
      minimumAndroidApi: 26,
      supportedAbis: ['arm64-v8a'],
      minimumRamMb: 2048,
      recommendedRamMb: 3072,
    },
    runtime: {
      provider: 'cpu',
      defaultThreads: 4,
    },
  },
  {
    id: 'sherpa-zipformer-hi-int8',
    displayName: 'Hindi – Zipformer (INT8)',
    languages: ['hi-IN'],
    architecture: 'zipformer2',
    recognitionMode: 'streaming',
    quantization: 'int8',
    version: '1.0.0',
    files: [
      {
        name: 'encoder.int8.onnx',
        url: 'https://huggingface.co/csukuangfj/sherpa-onnx-streaming-zipformer-hindi-2023-08-01/resolve/main/encoder-epoch-99-avg-1.int8.onnx',
        sizeBytes: 25_000_000,
        sha256: '',
      },
      {
        name: 'decoder.onnx',
        url: 'https://huggingface.co/csukuangfj/sherpa-onnx-streaming-zipformer-hindi-2023-08-01/resolve/main/decoder-epoch-99-avg-1.onnx',
        sizeBytes: 4_500_000,
        sha256: '',
      },
      {
        name: 'joiner.int8.onnx',
        url: 'https://huggingface.co/csukuangfj/sherpa-onnx-streaming-zipformer-hindi-2023-08-01/resolve/main/joiner-epoch-99-avg-1.int8.onnx',
        sizeBytes: 2_400_000,
        sha256: '',
      },
      {
        name: 'tokens.txt',
        url: 'https://huggingface.co/csukuangfj/sherpa-onnx-streaming-zipformer-hindi-2023-08-01/resolve/main/tokens.txt',
        sizeBytes: 100_000,
        sha256: '',
      },
    ],
    compatibility: {
      minimumAndroidApi: 26,
      supportedAbis: ['arm64-v8a'],
      minimumRamMb: 2048,
      recommendedRamMb: 3072,
    },
    runtime: {
      provider: 'cpu',
      defaultThreads: 4,
    },
  },
  {
    id: 'sherpa-zipformer-te-int8',
    displayName: 'Telugu – Zipformer (INT8)',
    languages: ['te-IN'],
    architecture: 'zipformer2',
    recognitionMode: 'streaming',
    quantization: 'int8',
    version: '1.0.0',
    files: [
      {
        name: 'encoder.int8.onnx',
        url: 'https://huggingface.co/csukuangfj/sherpa-onnx-streaming-zipformer-telugu-2023-08-01/resolve/main/encoder-epoch-99-avg-1.int8.onnx',
        sizeBytes: 26_000_000,
        sha256: '',
      },
      {
        name: 'decoder.onnx',
        url: 'https://huggingface.co/csukuangfj/sherpa-onnx-streaming-zipformer-telugu-2023-08-01/resolve/main/decoder-epoch-99-avg-1.onnx',
        sizeBytes: 5_200_000,
        sha256: '',
      },
      {
        name: 'joiner.int8.onnx',
        url: 'https://huggingface.co/csukuangfj/sherpa-onnx-streaming-zipformer-telugu-2023-08-01/resolve/main/joiner-epoch-99-avg-1.int8.onnx',
        sizeBytes: 2_700_000,
        sha256: '',
      },
      {
        name: 'tokens.txt',
        url: 'https://huggingface.co/csukuangfj/sherpa-onnx-streaming-zipformer-telugu-2023-08-01/resolve/main/tokens.txt',
        sizeBytes: 100_000,
        sha256: '',
      },
    ],
    compatibility: {
      minimumAndroidApi: 26,
      supportedAbis: ['arm64-v8a'],
      minimumRamMb: 2048,
      recommendedRamMb: 3072,
    },
    runtime: {
      provider: 'cpu',
      defaultThreads: 4,
    },
  },
  {
    id: 'sherpa-indicconformer-te-int8',
    displayName: 'Telugu – AI4Bharat IndicConformer (INT8)',
    languages: ['te-IN'],
    architecture: 'nemo_ctc',
    recognitionMode: 'offline',
    quantization: 'int8',
    version: '1.0.0',
    files: [
      {
        name: 'model.int8.onnx',
        url: 'https://huggingface.co/parismitaglobalsolutions/indicconformer-sherpa-onnx/resolve/main/te/model.int8.onnx',
        sizeBytes: 120_000_000,
        sha256: '',
      },
      {
        name: 'tokens.txt',
        url: 'https://huggingface.co/parismitaglobalsolutions/indicconformer-sherpa-onnx/resolve/main/tokens.txt',
        sizeBytes: 120_000,
        sha256: '',
      },
    ],
    compatibility: {
      minimumAndroidApi: 26,
      supportedAbis: ['arm64-v8a'],
      minimumRamMb: 3072,
      recommendedRamMb: 4096,
    },
    runtime: {
      provider: 'cpu',
      defaultThreads: 4,
    },
  },
  {
    id: 'sherpa-indicconformer-hi-int8',
    displayName: 'Hindi – AI4Bharat IndicConformer (INT8)',
    languages: ['hi-IN'],
    architecture: 'nemo_ctc',
    recognitionMode: 'offline',
    quantization: 'int8',
    version: '1.0.0',
    files: [
      {
        name: 'model.int8.onnx',
        url: 'https://huggingface.co/parismitaglobalsolutions/indicconformer-sherpa-onnx/resolve/main/hi/model.int8.onnx',
        sizeBytes: 120_000_000,
        sha256: '',
      },
      {
        name: 'tokens.txt',
        url: 'https://huggingface.co/parismitaglobalsolutions/indicconformer-sherpa-onnx/resolve/main/tokens.txt',
        sizeBytes: 120_000,
        sha256: '',
      },
    ],
    compatibility: {
      minimumAndroidApi: 26,
      supportedAbis: ['arm64-v8a'],
      minimumRamMb: 3072,
      recommendedRamMb: 4096,
    },
    runtime: {
      provider: 'cpu',
      defaultThreads: 4,
    },
  },
  {
    id: 'sherpa-whisper-small-int8',
    displayName: 'Multilingual – Whisper Small (INT8 · Translate)',
    languages: ['en-IN', 'en-US', 'hi-IN', 'te-IN'],
    architecture: 'whisper',
    recognitionMode: 'offline',
    quantization: 'int8',
    version: '1.0.0',
    files: [
      {
        name: 'small-encoder.int8.onnx',
        url: 'https://huggingface.co/csukuangfj/sherpa-onnx-whisper-small/resolve/main/small-encoder.int8.onnx',
        sizeBytes: 112_000_000,
        sha256: '',
      },
      {
        name: 'small-decoder.int8.onnx',
        url: 'https://huggingface.co/csukuangfj/sherpa-onnx-whisper-small/resolve/main/small-decoder.int8.onnx',
        sizeBytes: 262_000_000,
        sha256: '',
      },
      {
        name: 'small-tokens.txt',
        url: 'https://huggingface.co/csukuangfj/sherpa-onnx-whisper-small/resolve/main/small-tokens.txt',
        sizeBytes: 820_000,
        sha256: '',
      },
    ],
    compatibility: {
      minimumAndroidApi: 26,
      supportedAbis: ['arm64-v8a'],
      minimumRamMb: 4096,
      recommendedRamMb: 6144,
    },
    runtime: {
      provider: 'cpu',
      defaultThreads: 4,
    },
  },
];

// ─── SpeechModelCatalog ──────────────────────────────────────────────────────

/**
 * In-memory registry of `SpeechModelManifest` entries.
 *
 * Usage:
 * ```ts
 * const catalog = new SpeechModelCatalog();
 * await catalog.load('https://cdn.example.com/speech-models.json');
 * const models = catalog.getForLanguage('en-IN');
 * ```
 */
export class SpeechModelCatalog {
  private models: Map<string, SpeechModelManifest> = new Map();

  constructor() {
    // Pre-populate from the bundled seed catalog so callers that never call
    // `load()` still have a minimal set of models to work with.
    for (const m of SEED_CATALOG) {
      this.models.set(m.id, m);
    }
  }

  /**
   * Fetches a remote catalog JSON and merges it into the in-memory registry.
   * Falls back to the bundled seed catalog if the fetch fails.
   *
   * @param catalogUrl - Optional CDN URL. When omitted, only the seed catalog
   *                     is used (a no-op if the catalog is already loaded).
   */
  async load(catalogUrl?: string): Promise<void> {
    if (!catalogUrl) return;

    try {
      const response = await fetch(catalogUrl, { method: 'GET' });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} fetching catalog: ${catalogUrl}`);
      }
      const data: unknown = await response.json();
      if (!Array.isArray(data)) {
        throw new Error('Catalog JSON must be an array of SpeechModelManifest objects.');
      }
      for (const entry of data as SpeechModelManifest[]) {
        if (entry && typeof entry.id === 'string') {
          this.models.set(entry.id, entry);
        }
      }
    } catch (err) {
      console.warn('[SpeechModelCatalog] Failed to load remote catalog, using seed:', err);
      // Seed catalog is already loaded from the constructor — no further action needed.
    }
  }

  /**
   * Returns all models currently registered in the catalog.
   */
  getAll(): SpeechModelManifest[] {
    return Array.from(this.models.values());
  }

  /**
   * Looks up a model by its unique identifier.
   * @returns The manifest, or `undefined` if not found.
   */
  getById(id: string): SpeechModelManifest | undefined {
    return this.models.get(id);
  }

  /**
   * Returns all models that support the specified BCP-47 language tag
   * (case-insensitive comparison).
   */
  getForLanguage(language: string): SpeechModelManifest[] {
    const langLower = language.toLowerCase();
    return Array.from(this.models.values()).filter((m) =>
      m.languages.some((l) => l.toLowerCase() === langLower)
    );
  }
}
