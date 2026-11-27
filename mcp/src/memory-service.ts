import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import sqliteWasm from 'node-sqlite3-wasm';
import {
  ActiveProjectContext,
  MemoryCategory,
  MemoryConfidence,
  MemoryEntry,
  MemorySearchResult,
  PendingMemoryProposal,
} from './types.js';

const { Database } = sqliteWasm;
type SqliteDatabase = InstanceType<typeof Database>;

const VALID_CATEGORIES = new Set<MemoryCategory>([
  'architecture',
  'business_rule',
  'coding',
  'server',
  'decision',
]);

const VALID_CONFIDENCES = new Set<MemoryConfidence>(['verified', 'assumed', 'pending']);

/**
 * Manages scoped project memory with atomic Markdown entries, a compact INDEX.md,
 * a SQLite FTS5 index (index.db), and a batch pending-memory proposal queue.
 */
export class MemoryService {
  constructor(private context: ActiveProjectContext) {}

  /** Private per-(profile, project) directory outside Git. */
  public getPrivateMemoryDir(): string {
    const baseDir =
      process.env.WORKBENCH_MEMORY_DIR || path.join(os.homedir(), '.local', 'share', 'agent-memory');
    const dir = path.join(
      baseDir,
      this.sanitizeSlug(this.context.manifest.profile),
      this.sanitizeSlug(this.context.manifest.project_id)
    );
    fs.mkdirSync(path.join(dir, 'entries'), { recursive: true });
    return dir;
  }

  /** Project-local `.agent/memory` directory (for legacy markdown + pending queue). */
  public getLocalMemoryDir(): string {
    const relativePath = this.context.manifest.memory?.local_path || '.agent/memory';
    const dir = path.join(this.context.rootPath, relativePath);
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  private getEntriesDir(): string {
    return path.join(this.getPrivateMemoryDir(), 'entries');
  }

  private getIndexMdPath(): string {
    return path.join(this.getPrivateMemoryDir(), 'INDEX.md');
  }

  private getIndexDbPath(): string {
    return path.join(this.getPrivateMemoryDir(), 'index.db');
  }

  private getPendingFilePath(): string {
    return path.join(this.getLocalMemoryDir(), 'pending-memory.md');
  }

  private sanitizeSlug(raw: string): string {
    const cleaned = raw
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, '-')
      .replace(/^-+|-+$/g, '');
    if (!cleaned) {
      throw new Error(`Invalid identifier '${raw}'. Use alphanumeric characters, hyphens, or underscores.`);
    }
    return cleaned;
  }

  private normalizeCategory(raw?: string): MemoryCategory {
    const val = (raw || 'architecture').trim().toLowerCase() as MemoryCategory;
    return VALID_CATEGORIES.has(val) ? val : 'architecture';
  }

  private normalizeConfidence(raw?: string): MemoryConfidence {
    const val = (raw || 'verified').trim().toLowerCase() as MemoryConfidence;
    return VALID_CONFIDENCES.has(val) ? val : 'verified';
  }

  private deriveSummary(information: string, summary?: string): string {
    if (summary && summary.trim()) {
      return summary.trim().replace(/\s+/g, ' ');
    }
    const firstLine = information.trim().split(/\r?\n/)[0].replace(/\s+/g, ' ');
    return firstLine.length > 120 ? `${firstLine.slice(0, 117)}...` : firstLine;
  }

  private deriveTitle(id: string, title?: string): string {
    if (title && title.trim()) {
      return title.trim();
    }
    return id
      .split(/[-_]+/)
      .filter(Boolean)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ');
  }

  private withDatabase<T>(fn: (db: SqliteDatabase) => T): T {
    const db = new Database(this.getIndexDbPath());
    try {
      db.exec(`
        CREATE TABLE IF NOT EXISTS memories (
          id TEXT PRIMARY KEY,
          project_id TEXT NOT NULL,
          category TEXT NOT NULL,
          title TEXT NOT NULL,
          summary TEXT NOT NULL,
          body TEXT NOT NULL,
          source TEXT NOT NULL,
          verified_date TEXT NOT NULL,
          confidence TEXT NOT NULL,
          file_path TEXT NOT NULL,
          mtime_ms INTEGER NOT NULL
        );
        CREATE VIRTUAL TABLE IF NOT EXISTS memories_fts USING fts5(
          id UNINDEXED,
          category,
          title,
          summary,
          body,
          source
        );
      `);
      return fn(db);
    } finally {
      db.close();
    }
  }

  private parseAtomicEntryFile(filePath: string): MemoryEntry | null {
    const content = fs.readFileSync(filePath, 'utf-8');
    const fmMatch = content.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
    if (!fmMatch) {
      return null;
    }

    const meta: Record<string, string> = {};
    for (const line of fmMatch[1].split(/\r?\n/)) {
      const idx = line.indexOf(':');
      if (idx === -1) continue;
      const key = line.slice(0, idx).trim();
      const val = line.slice(idx + 1).trim().replace(/^["']|["']$/g, '');
      meta[key] = val;
    }

    const id = meta.id || path.basename(filePath, '.md');
    const body = fmMatch[2].trim();
    return {
      id,
      project_id: meta.project_id || this.context.manifest.project_id,
      category: this.normalizeCategory(meta.category),
      title: meta.title || this.deriveTitle(id),
      summary: meta.summary || this.deriveSummary(body),
      information: body,
      source: meta.source || 'atomic-markdown',
      verified_date: meta.verified_date || new Date().toISOString().split('T')[0],
      confidence: this.normalizeConfidence(meta.confidence),
      file_path: filePath,
    };
  }

  private parseLegacyBlockFile(filePath: string): MemoryEntry[] {
    const content = fs.readFileSync(filePath, 'utf-8');
    const blocks = content.split(/(?=###\s+\[)/g);
    const entries: MemoryEntry[] = [];

    for (const block of blocks) {
      if (!block.trim().startsWith('### [')) continue;

      const idMatch = block.match(/###\s+\[(.*?)\]\s+(.*)/);
      const categoryMatch = block.match(/-\s+\*\*Category:\*\*\s+`?([a-z_]+)`?/i);
      const infoMatch = block.match(/-\s+\*\*Information:\*\*\s+(.*)/i);
      const sourceMatch = block.match(/-\s+\*\*Source:\*\*\s+(.*)/i);
      const dateMatch = block.match(/-\s+\*\*Verified Date:\*\*\s+(.*)/i);
      const confMatch = block.match(/-\s+\*\*Confidence:\*\*\s+`?([a-z]+)`?/i);

      const rawId = idMatch ? idMatch[1].split(':').pop() || idMatch[1] : path.basename(filePath, '.md');
      const info = infoMatch ? infoMatch[1].trim() : block.trim();
      entries.push({
        id: this.sanitizeSlug(rawId),
        project_id: this.context.manifest.project_id,
        category: this.normalizeCategory(categoryMatch?.[1]),
        title: idMatch?.[2]?.trim() || this.deriveTitle(rawId),
        summary: this.deriveSummary(info),
        information: info,
        source: sourceMatch ? sourceMatch[1].trim() : path.basename(filePath),
        verified_date: dateMatch ? dateMatch[1].trim() : new Date().toISOString().split('T')[0],
        confidence: this.normalizeConfidence(confMatch?.[1]),
        file_path: filePath,
      });
    }

    return entries;
  }

  private collectAllDiskEntries(): Array<{ entry: MemoryEntry; mtimeMs: number }> {
    const collected = new Map<string, { entry: MemoryEntry; mtimeMs: number }>();

    // 1. Legacy `.agent/memory/*.md` blocks (lower precedence than atomic entries)
    const localDir = this.getLocalMemoryDir();
    for (const file of fs.readdirSync(localDir)) {
      if (!file.endsWith('.md')) continue;
      if (file === 'README.md' || file === 'pending-memory.md' || file === 'INDEX.md') continue;
      const filePath = path.join(localDir, file);
      const stat = fs.statSync(filePath);
      if (!stat.isFile()) continue;
      for (const entry of this.parseLegacyBlockFile(filePath)) {
        collected.set(entry.id, { entry, mtimeMs: Math.trunc(stat.mtimeMs) });
      }
    }

    // 2. Atomic entries in `~/.local/share/agent-memory/<profile>/<project>/entries/*.md`
    const entriesDir = this.getEntriesDir();
    for (const file of fs.readdirSync(entriesDir)) {
      if (!file.endsWith('.md')) continue;
      const filePath = path.join(entriesDir, file);
      const stat = fs.statSync(filePath);
      if (!stat.isFile()) continue;
      const entry = this.parseAtomicEntryFile(filePath);
      if (entry) {
        collected.set(entry.id, { entry, mtimeMs: Math.trunc(stat.mtimeMs) });
      }
    }

    return Array.from(collected.values()).sort((a, b) => a.entry.id.localeCompare(b.entry.id));
  }

  /** Synchronizes SQLite FTS5 `index.db` and `INDEX.md` with Markdown files on disk. */
  public syncIndex(): { indexedCount: number; indexMdPath: string; indexDbPath: string } {
    const diskEntries = this.collectAllDiskEntries();

    this.withDatabase((db) => {
      const existingRows = db.all('SELECT id, mtime_ms FROM memories') as Array<{
        id: string;
        mtime_ms: number;
      }>;
      const existingMap = new Map(existingRows.map((r) => [r.id, Number(r.mtime_ms)]));
      const diskIds = new Set(diskEntries.map((d) => d.entry.id));

      db.exec('BEGIN');
      try {
        for (const existingId of existingMap.keys()) {
          if (!diskIds.has(existingId)) {
            db.run('DELETE FROM memories WHERE id = ?', [existingId]);
            db.run('DELETE FROM memories_fts WHERE id = ?', [existingId]);
          }
        }

        for (const { entry, mtimeMs } of diskEntries) {
          if (existingMap.get(entry.id) === mtimeMs) {
            continue;
          }

          const title = this.deriveTitle(entry.id, entry.title);
          const summary = this.deriveSummary(entry.information, entry.summary);

          db.run('DELETE FROM memories WHERE id = ?', [entry.id]);
          db.run('DELETE FROM memories_fts WHERE id = ?', [entry.id]);

          db.run(
            `INSERT INTO memories (id, project_id, category, title, summary, body, source, verified_date, confidence, file_path, mtime_ms)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              entry.id,
              entry.project_id,
              entry.category,
              title,
              summary,
              entry.information,
              entry.source,
              entry.verified_date,
              entry.confidence,
              entry.file_path || '',
              mtimeMs,
            ]
          );

          db.run(
            `INSERT INTO memories_fts (id, category, title, summary, body, source)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [entry.id, entry.category, title, summary, entry.information, entry.source]
          );
        }

        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
    });

    this.writeIndexMarkdown(diskEntries.map((d) => d.entry));

    return {
      indexedCount: diskEntries.length,
      indexMdPath: this.getIndexMdPath(),
      indexDbPath: this.getIndexDbPath(),
    };
  }

  private writeIndexMarkdown(entries: MemoryEntry[]): void {
    const lines = [
      `# Memory Index: ${this.context.manifest.project_id} (${this.context.manifest.profile})`,
      '',
      `> Compact Index-Then-Read catalog (${entries.length} entries). Use \`read_memory\` with an entry \`id\` to inspect full details.`,
      '',
    ];

    if (entries.length === 0) {
      lines.push('_No memory entries recorded yet._');
    } else {
      for (const entry of entries) {
        const title = this.deriveTitle(entry.id, entry.title);
        const summary = this.deriveSummary(entry.information, entry.summary);
        lines.push(`- \`${entry.id}\` [${entry.category}] **${title}** — ${summary}`);
      }
    }

    lines.push('');
    fs.writeFileSync(this.getIndexMdPath(), lines.join('\n'), 'utf-8');
  }

  private buildFtsQuery(rawQuery: string): string | null {
    const tokens = rawQuery
      .trim()
      .split(/\s+/)
      .map((t) => t.replace(/"/g, '').trim())
      .filter(Boolean);

    if (tokens.length === 0) {
      return null;
    }

    // Quote each token so punctuation (-, /, ., :) cannot trigger FTS5 syntax errors.
    return tokens.map((t) => `"${t}"*`).join(' AND ');
  }

  /**
   * Searches active project memories via SQLite FTS5 (`index.db`).
   * Returns compact index metadata and summaries without dumping full bodies.
   */
  public searchMemory(query: string, category?: string, limit = 20): MemorySearchResult[] {
    this.syncIndex();
    const normalizedCategory = category ? this.normalizeCategory(category) : undefined;
    const ftsQuery = this.buildFtsQuery(query);

    return this.withDatabase((db) => {
      if (!ftsQuery) {
        const sql = normalizedCategory
          ? `SELECT id, project_id, category, title, summary, source, verified_date, confidence
             FROM memories WHERE category = ? ORDER BY verified_date DESC, id ASC LIMIT ?`
          : `SELECT id, project_id, category, title, summary, source, verified_date, confidence
             FROM memories ORDER BY verified_date DESC, id ASC LIMIT ?`;
        const params = normalizedCategory ? [normalizedCategory, limit] : [limit];
        return db.all(sql, params) as unknown as MemorySearchResult[];
      }

      const sql = normalizedCategory
        ? `SELECT m.id, m.project_id, m.category, m.title, m.summary, m.source, m.verified_date, m.confidence,
                  snippet(memories_fts, 4, '[', ']', '...', 18) AS snippet
           FROM memories_fts
           JOIN memories m ON m.id = memories_fts.id
           WHERE memories_fts MATCH ? AND m.category = ?
           ORDER BY bm25(memories_fts)
           LIMIT ?`
        : `SELECT m.id, m.project_id, m.category, m.title, m.summary, m.source, m.verified_date, m.confidence,
                  snippet(memories_fts, 4, '[', ']', '...', 18) AS snippet
           FROM memories_fts
           JOIN memories m ON m.id = memories_fts.id
           WHERE memories_fts MATCH ?
           ORDER BY bm25(memories_fts)
           LIMIT ?`;
      const params = normalizedCategory ? [ftsQuery, normalizedCategory, limit] : [ftsQuery, limit];
      return db.all(sql, params) as unknown as MemorySearchResult[];
    });
  }

  /** Reads the full atomic memory entry by `id` (Index-Then-Read step 2). */
  public readMemory(id: string): MemoryEntry {
    const safeId = this.sanitizeSlug(id);
    const atomicPath = path.join(this.getEntriesDir(), `${safeId}.md`);
    if (fs.existsSync(atomicPath)) {
      const parsed = this.parseAtomicEntryFile(atomicPath);
      if (parsed) return parsed;
    }

    const match = this.collectAllDiskEntries().find((d) => d.entry.id === safeId);
    if (!match) {
      throw new Error(
        `Memory entry '${safeId}' not found in project '${this.context.manifest.project_id}'.`
      );
    }
    return match.entry;
  }

  /** Returns the compact `INDEX.md` contents for session-start or overview inspection. */
  public getIndexMarkdown(): string {
    this.syncIndex();
    return fs.readFileSync(this.getIndexMdPath(), 'utf-8');
  }

  /** Saves an approved memory entry as an atomic Markdown file and refreshes INDEX.md + index.db. */
  public saveMemory(entry: MemoryEntry): string {
    const safeId = this.sanitizeSlug(entry.id);
    const category = this.normalizeCategory(entry.category);
    const confidence = this.normalizeConfidence(entry.confidence);
    const title = this.deriveTitle(safeId, entry.title);
    const summary = this.deriveSummary(entry.information, entry.summary);
    const verifiedDate = entry.verified_date || new Date().toISOString().split('T')[0];

    const filePath = path.join(this.getEntriesDir(), `${safeId}.md`);
    const content = [
      '---',
      `id: ${safeId}`,
      `project_id: ${this.context.manifest.project_id}`,
      `profile: ${this.context.manifest.profile}`,
      `category: ${category}`,
      `title: ${title}`,
      `summary: ${summary}`,
      `source: ${entry.source}`,
      `verified_date: ${verifiedDate}`,
      `confidence: ${confidence}`,
      '---',
      '',
      entry.information.trim(),
      '',
    ].join('\n');

    fs.writeFileSync(filePath, content, 'utf-8');
    this.syncIndex();

    return `Saved atomic memory '${safeId}' (${category}) to ${filePath} and updated INDEX.md + FTS5 index.`;
  }

  /** Appends a proposed memory entry to `.agent/memory/pending-memory.md` for batch review. */
  public proposeMemory(params: {
    id: string;
    category: MemoryCategory;
    title?: string;
    summary?: string;
    information: string;
    source: string;
    confidence?: MemoryConfidence;
  }): PendingMemoryProposal {
    const safeId = this.sanitizeSlug(params.id);
    const category = this.normalizeCategory(params.category);
    const confidence = this.normalizeConfidence(params.confidence || 'assumed');
    const title = this.deriveTitle(safeId, params.title);
    const summary = this.deriveSummary(params.information, params.summary);
    const proposedAt = new Date().toISOString().split('T')[0];

    const pendingPath = this.getPendingFilePath();
    if (!fs.existsSync(pendingPath)) {
      fs.writeFileSync(
        pendingPath,
        '# Pending Memory Proposals\n\n> Batch queue for proposed lessons reviewed at task handoff.\n',
        'utf-8'
      );
    }

    const existing = this.listPendingMemories().filter((p) => p.id !== safeId);
    const nextProposal: PendingMemoryProposal = {
      id: safeId,
      category,
      title,
      summary,
      information: params.information.trim(),
      source: params.source.trim(),
      confidence,
      proposed_at: proposedAt,
    };
    existing.push(nextProposal);
    this.writePendingFile(existing);

    return nextProposal;
  }

  /** Lists all queued proposals in `.agent/memory/pending-memory.md`. */
  public listPendingMemories(): PendingMemoryProposal[] {
    const pendingPath = this.getPendingFilePath();
    if (!fs.existsSync(pendingPath)) {
      return [];
    }

    const content = fs.readFileSync(pendingPath, 'utf-8');
    const blocks = content.split(/(?=^###\s+\[)/m);
    const proposals: PendingMemoryProposal[] = [];

    for (const block of blocks) {
      if (!block.trim().startsWith('### [')) continue;
      const headerMatch = block.match(/^###\s+\[([^\]]+)\]\s*(.*)/);
      if (!headerMatch) continue;

      const rawId = headerMatch[1].split(':').pop() || headerMatch[1];
      const title = headerMatch[2].trim() || this.deriveTitle(rawId);
      const categoryMatch = block.match(/^-\s+\*\*Category:\*\*\s+`?([a-z_]+)`?/im);
      const summaryMatch = block.match(/^-\s+\*\*Summary:\*\*\s+(.*)/im);
      const infoMatch = block.match(/^-\s+\*\*Information:\*\*\s+([\s\S]*?)(?=^-\s+\*\*[A-Za-z ]+:\*\*|(?![\s\S]))/im);
      const sourceMatch = block.match(/^-\s+\*\*Source:\*\*\s+(.*)/im);
      const confMatch = block.match(/^-\s+\*\*Confidence:\*\*\s+`?([a-z]+)`?/im);
      const dateMatch = block.match(/^-\s+\*\*Proposed Date:\*\*\s+(.*)/im);

      const info = infoMatch ? infoMatch[1].trim() : '';
      proposals.push({
        id: this.sanitizeSlug(rawId),
        category: this.normalizeCategory(categoryMatch?.[1]),
        title,
        summary: this.deriveSummary(info, summaryMatch?.[1]),
        information: info,
        source: sourceMatch ? sourceMatch[1].trim() : 'session-observation',
        confidence: this.normalizeConfidence(confMatch?.[1] || 'assumed'),
        proposed_at: dateMatch ? dateMatch[1].trim() : new Date().toISOString().split('T')[0],
      });
    }

    return proposals;
  }

  /** Promotes specified (or all) pending proposals into permanent atomic memory and clears them from the queue. */
  public promotePendingMemories(ids?: string[]): {
    promoted: string[];
    remaining: number;
  } {
    const proposals = this.listPendingMemories();
    if (proposals.length === 0) {
      return { promoted: [], remaining: 0 };
    }

    const targetIds = ids && ids.length > 0 ? new Set(ids.map((id) => this.sanitizeSlug(id))) : null;
    const toPromote = targetIds ? proposals.filter((p) => targetIds.has(p.id)) : proposals;
    const remaining = targetIds ? proposals.filter((p) => !targetIds.has(p.id)) : [];

    const promoted: string[] = [];
    for (const item of toPromote) {
      this.saveMemory({
        id: item.id,
        project_id: this.context.manifest.project_id,
        category: item.category,
        title: item.title,
        summary: item.summary,
        information: item.information,
        source: item.source,
        verified_date: new Date().toISOString().split('T')[0],
        confidence: item.confidence === 'pending' ? 'verified' : item.confidence,
      });
      promoted.push(item.id);
    }

    this.writePendingFile(remaining);
    return { promoted, remaining: remaining.length };
  }

  private writePendingFile(proposals: PendingMemoryProposal[]): void {
    const header = [
      '# Pending Memory Proposals',
      '',
      '> Batch queue for proposed lessons, bug traps, and architectural patterns discovered during work.',
      '> Review and promote approved entries into permanent project memory at task handoff.',
      '',
    ];

    const body = proposals.map((p) =>
      [
        `### [${this.context.manifest.project_id}:${p.category}:${p.id}] ${p.title}`,
        `- **Category:** \`${p.category}\``,
        `- **Summary:** ${p.summary}`,
        `- **Information:** ${p.information}`,
        `- **Source:** ${p.source}`,
        `- **Proposed Date:** ${p.proposed_at}`,
        `- **Confidence:** \`${p.confidence}\``,
        '',
      ].join('\n')
    );

    fs.writeFileSync(this.getPendingFilePath(), [...header, ...body].join('\n'), 'utf-8');
  }
}
