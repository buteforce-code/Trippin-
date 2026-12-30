export type Row = Record<string, unknown>

export const OFFLINE = { message: 'TypeError: Failed to fetch', code: '' }

/** The few PostgREST calls the data layer uses, over in-memory tables. */
export class FakeSupabase {
  tables: Record<string, Row[]>
  /** Tables whose existing rows the caller may see but not change, as row-level security reports it. */
  locked = new Set<string>()
  failing = new Set<string>()
  /** This many of the next requests do their work, but their answers never arrive. */
  lostReplies = 0
  /** The next delete does its work, but its answer never arrives. */
  losesDeleteReply = false
  /** What `rpc` calls. Each gets the arguments, and its result is the answer. */
  functions: Record<string, (args: Row) => unknown> = {}
  removedFiles: string[] = []

  constructor(tables: Record<string, Row[]>) {
    this.tables = tables
  }

  async rpc(name: string, args: Row) {
    const data = this.functions[name](args)
    if (this.lostReplies === 0) return { data, error: null }
    this.lostReplies -= 1
    return { data: null, error: OFFLINE }
  }

  storage = {
    from: (bucket: string) => ({
      remove: async (paths: string[]) => {
        if (this.failing.has('storage')) return { data: null, error: OFFLINE }
        this.removedFiles = [...this.removedFiles, ...paths.map((path) => `${bucket}/${path}`)]
        return { data: [], error: null }
      },
    }),
  }

  from(table: string) {
    let filters: Row = {}
    const matches = (row: Row) => Object.entries(filters).every(([k, v]) => (Array.isArray(v) ? v.includes(row[k]) : row[k] === v))
    let run = (): Row[] => this.tables[table].filter(matches)
    const result = () => {
      if (this.failing.has(table)) return { data: null, error: OFFLINE }
      const data = run()
      if (this.lostReplies === 0) return { data, error: null }
      this.lostReplies -= 1
      return { data: null, error: OFFLINE }
    }
    const query = {
      select: () => query,
      retry: () => query,
      limit: () => query,
      abortSignal: () => query,
      order: (key: string, { ascending }: { ascending: boolean }) => {
        const inner = run
        run = () => [...inner()].sort((x, y) => ((x[key] as number) - (y[key] as number)) * (ascending ? 1 : -1))
        return query
      },
      match: (values: Row) => {
        filters = { ...filters, ...values }
        return query
      },
      eq: (k: string, v: unknown) => query.match({ [k]: v }),
      in: (k: string, v: unknown[]) => query.match({ [k]: v }),
      upsert: (row: Row, { ignoreDuplicates = false } = {}) => {
        run = () => {
          const old = this.tables[table].find((r) => r.id === row.id)
          if (old && ignoreDuplicates) return []
          const next = { created_at: '2026-06-24T10:00:00Z', ...old, ...row }
          this.tables[table] = [...this.tables[table].filter((r) => r.id !== row.id), next]
          return [next]
        }
        return query
      },
      insert: (row: Row) => {
        run = () => {
          this.tables[table] = [...this.tables[table], row]
          return [row]
        }
        return query
      },
      update: (patch: Row) => {
        run = () => {
          if (this.locked.has(table)) return []
          const hit = this.tables[table].filter(matches)
          this.tables[table] = this.tables[table].map((r) => (hit.includes(r) ? { ...r, ...patch } : r))
          return hit
        }
        return query
      },
      delete: () => {
        run = () => {
          if (this.locked.has(table)) return []
          const gone = this.tables[table].filter(matches)
          this.tables[table] = this.tables[table].filter((r) => !gone.includes(r))
          if (this.losesDeleteReply) this.lostReplies = 1
          this.losesDeleteReply = false
          return gone
        }
        return query
      },
      maybeSingle: async () => {
        const { data, error } = result()
        return { data: data?.[0] ?? null, error }
      },
      then: (resolve: (v: unknown) => unknown) => Promise.resolve(result()).then(resolve),
    }
    return query
  }
}
