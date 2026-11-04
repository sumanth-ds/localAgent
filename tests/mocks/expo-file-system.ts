export class Directory {
  uri: string;
  exists: boolean = false;

  constructor(uri: string) {
    this.uri = uri;
  }

  async create(): Promise<void> {
    this.exists = true;
  }

  async delete(): Promise<void> {
    this.exists = false;
  }

  list(): (Directory | File)[] {
    return [];
  }
}

export class File {
  uri: string;
  exists: boolean = false;
  private content: string | Uint8Array = '';

  constructor(uri: string) {
    this.uri = uri;
  }

  async create(): Promise<void> {
    this.exists = true;
  }

  async write(content: string | Uint8Array): Promise<void> {
    this.exists = true;
    this.content = content;
  }

  async text(): Promise<string> {
    if (typeof this.content === 'string') return this.content;
    return new TextDecoder().decode(this.content);
  }

  async delete(): Promise<void> {
    this.exists = false;
    this.content = '';
  }
}

export const Paths = {
  document: 'file:///data/user/0/com.localagent/files/',
  cache: 'file:///data/user/0/com.localagent/cache/',
  join: (...parts: string[]) => parts.join('/'),
};

export default {
  Directory,
  File,
  Paths,
};
