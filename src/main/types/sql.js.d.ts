declare module 'sql.js' {
  export interface BindParams {
    [key: string]: unknown;
  }

  export interface SqlStatement {
    bind(values?: unknown[] | BindParams): boolean;
    step(): boolean;
    getAsObject(params?: unknown[] | BindParams): Record<string, unknown>;
    free(): boolean;
  }

  export interface SqlDatabase {
    run(sql: string, params?: unknown[] | BindParams): SqlDatabase;
    prepare(sql: string, params?: unknown[] | BindParams): SqlStatement;
    export(): Uint8Array;
    close(): void;
  }

  export interface SqlJsStatic {
    Database: new (data?: ArrayLike<number> | Buffer | null) => SqlDatabase;
  }

  export interface SqlJsConfig {
    locateFile?: (file: string, prefix?: string) => string;
  }

  export default function initSqlJs(config?: SqlJsConfig): Promise<SqlJsStatic>;
}
