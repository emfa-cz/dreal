import type { DrealDb } from '../db.js';
import { notFound } from '../lib/errors.js';
import type { DreamRow, OwnerDto, Visibility } from '../lib/models.js';

export interface DreamAccess {
  dream: DreamRow;
  owner: OwnerDto;
  ownerDisabled: boolean;
  isOwner: boolean;
  canView: boolean;
}

interface AccessRow extends DreamRow {
  owner_username: string;
  owner_display_name: string;
  owner_disabled: number;
}

export function getDreamAccess(db: DrealDb, dreamId: string, viewerId: string): DreamAccess | null {
  const row = db.get<AccessRow>(
    `SELECT d.*, u.username AS owner_username, u.display_name AS owner_display_name, u.disabled AS owner_disabled
     FROM dreams d
     JOIN users u ON u.id = d.user_id
     WHERE d.id = ?`,
    dreamId,
  );
  if (!row) return null;

  const isOwner = row.user_id === viewerId;
  let canView = isOwner;

  if (!isOwner && row.owner_disabled === 0) {
    if (row.visibility === 'members') {
      canView = true;
    } else if (row.visibility === 'users') {
      const share = db.get<{ found: number }>(
        'SELECT 1 AS found FROM dream_shares WHERE dream_id = ? AND user_id = ?',
        dreamId,
        viewerId,
      );
      canView = Boolean(share);
    }
  }

  return {
    dream: row,
    owner: {
      id: row.user_id,
      username: row.owner_username,
      displayName: row.owner_display_name,
    },
    ownerDisabled: row.owner_disabled !== 0,
    isOwner,
    canView,
  };
}

export function requireDreamAccess(db: DrealDb, dreamId: string, viewerId: string): DreamAccess {
  const access = getDreamAccess(db, dreamId, viewerId);
  if (!access || !access.canView) {
    throw notFound('Dream not found.');
  }
  return access;
}

export function requireDreamOwner(db: DrealDb, dreamId: string, viewerId: string): DreamAccess {
  const access = requireDreamAccess(db, dreamId, viewerId);
  if (!access.isOwner) {
    // Return 404 rather than 403 so IDs of other people's private dreams cannot be probed.
    throw notFound('Dream not found.');
  }
  return access;
}

export function visibilityLabel(visibility: Visibility): string {
  if (visibility === 'members') return 'All members';
  if (visibility === 'users') return 'Selected people';
  return 'Only me';
}
