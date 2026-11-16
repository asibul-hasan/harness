import * as fs from 'node:fs';
import * as path from 'node:path';
import { ActiveProjectContext, MemoryEntry } from './types.js';

export class MemoryService {
  constructor(private context: ActiveProjectContext) {}

  private getMemoryDir(): string {
    const relativePath = this.context.manifest.memory?.local_path || '.agent/memory';
    const dir = path.join(this.context.rootPath, relativePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    return dir;
  }

  public searchMemory(query: string, category?: string): MemoryEntry[] {
    const memoryDir = this.getMemoryDir();
    const files = fs.readdirSync(memoryDir).filter((f: string) => f.endsWith('.md'));
    const results: MemoryEntry[] = [];
    const lowerQuery = query.toLowerCase();

    for (const file of files) {
      const filePath = path.join(memoryDir, file);
      const content = fs.readFileSync(filePath, 'utf-8');
      const blocks = content.split(/(?=###\s+\[)/g);

      for (const block of blocks) {
        if (!block.trim().startsWith('### [')) continue;
        if (lowerQuery && !block.toLowerCase().includes(lowerQuery)) continue;

        // Simple markdown parsing of entry block
        const idMatch = block.match(/###\s+\[(.*?)\]\s+(.*)/);
        const categoryMatch = block.match(/-\s+\*\*Category:\*\*\s+`?([a-z_]+)`?/i);
        const infoMatch = block.match(/-\s+\*\*Information:\*\*\s+(.*)/i);
        const sourceMatch = block.match(/-\s+\*\*Source:\*\*\s+(.*)/i);
        const dateMatch = block.match(/-\s+\*\*Verified Date:\*\*\s+(.*)/i);
        const confMatch = block.match(/-\s+\*\*Confidence:\*\*\s+`?([a-z]+)`?/i);

        const entryCategory = (categoryMatch ? categoryMatch[1].toLowerCase() : 'architecture') as MemoryEntry['category'];
        if (category && entryCategory !== category.toLowerCase()) continue;

        results.push({
          id: idMatch ? idMatch[1] : file,
          project_id: this.context.manifest.project_id,
          category: entryCategory,
          information: infoMatch ? infoMatch[1].trim() : block.trim(),
          source: sourceMatch ? sourceMatch[1].trim() : 'local-markdown',
          verified_date: dateMatch ? dateMatch[1].trim() : new Date().toISOString().split('T')[0],
          confidence: (confMatch ? confMatch[1].toLowerCase() : 'verified') as MemoryEntry['confidence'],
        });
      }
    }

    return results;
  }

  public saveMemory(entry: MemoryEntry): string {
    const memoryDir = this.getMemoryDir();
    const targetFile = path.join(memoryDir, `${entry.category}.md`);

    const formatted = `
### [${this.context.manifest.project_id}:${entry.category}:${entry.id}] ${entry.id}
- **Project ID:** \`${this.context.manifest.project_id}\`
- **Category:** \`${entry.category}\`
- **Information:** ${entry.information}
- **Source:** ${entry.source}
- **Verified Date:** ${entry.verified_date || new Date().toISOString().split('T')[0]}
- **Confidence:** \`${entry.confidence}\`
`;

    fs.appendFileSync(targetFile, formatted, 'utf-8');
    return `Saved memory entry '${entry.id}' to ${entry.category}.md in project ${this.context.manifest.project_id}.`;
  }
}
