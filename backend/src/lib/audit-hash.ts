import { createHash } from 'node:crypto';

export const auditGenesisHash = '0'.repeat(64);

export function computeAuditHash(input: {
  previousHash: string;
  scanId: string;
  actorId: string;
  action: string;
  createdAt: Date | string;
}): string {
  const raw = typeof input.createdAt === 'string' ? input.createdAt : input.createdAt.toISOString();
  const precise = raw.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}:\d{2})\.(\d{1,6})Z$/);
  const timestamp = precise
    ? `${precise[1]}T${precise[2]}.${precise[3]!.padEnd(6, '0')}Z`
    : new Date(raw).toISOString().replace(/\.(\d{3})Z$/, '.$1000Z');
  const payload = [input.previousHash, input.scanId, input.actorId, input.action, timestamp].join('|');
  return createHash('sha256').update(payload, 'utf8').digest('hex');
}

export type AuditEntry = {
  id: number;
  scan_id: string;
  actor_id: string;
  action: string;
  created_at: Date | string;
  prev_hash: string;
  hash: string;
};

export function verifyAuditEntries(entries: AuditEntry[]): { valid: boolean; checked: number; brokenAt?: number } {
  let previousHash = auditGenesisHash;
  for (const [index, entry] of entries.entries()) {
    const expected = computeAuditHash({
      previousHash,
      scanId: entry.scan_id,
      actorId: entry.actor_id,
      action: entry.action,
      createdAt: entry.created_at,
    });
    if (entry.prev_hash !== previousHash || entry.hash !== expected) {
      return { valid: false, checked: index + 1, brokenAt: entry.id };
    }
    previousHash = entry.hash;
  }
  return { valid: true, checked: entries.length };
}
