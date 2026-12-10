import { centralPrisma } from './prisma';
import { parseUserFromRequest } from './branch-server';
import { resolveStaffRole } from './user-role';
import { ADMIN_CASH_ROLES } from './user-cash-account';

let linkedCashColumnEnsured = false;

/**
 * Ensures `users.linked_cash_account_id` exists in the central DB.
 * IMPORTANT: Always call OUTSIDE prisma.$transaction() in MySQL (DDL triggers implicit commit).
 */
export async function ensureUserLinkedCashAccountColumn(db = centralPrisma) {
  if (linkedCashColumnEnsured) return;
  try {
    const cols = await db.$queryRawUnsafe(
      `SHOW COLUMNS FROM users LIKE 'linked_cash_account_id'`
    );
    if (!Array.isArray(cols) || cols.length === 0) {
      await db.$executeRawUnsafe(
        `ALTER TABLE users ADD COLUMN linked_cash_account_id INT NULL DEFAULT NULL`
      );
    }
    linkedCashColumnEnsured = true;
  } catch (err) {
    const msg = String(err?.message || '');
    if (msg.toLowerCase().includes('duplicate column')) {
      linkedCashColumnEnsured = true;
      return;
    }
    console.warn('⚠️ ensureUserLinkedCashAccountColumn failed:', msg);
  }
}

export async function getUserLinkedCashAccountId(userId) {
  const uid = parseInt(userId, 10);
  if (!Number.isFinite(uid) || uid <= 0) return null;
  await ensureUserLinkedCashAccountColumn();
  try {
    const rows = await centralPrisma.$queryRawUnsafe(
      `SELECT linked_cash_account_id FROM users WHERE user_id = ? LIMIT 1`,
      uid
    );
    const val = rows?.[0]?.linked_cash_account_id;
    const parsed = val != null ? parseInt(val, 10) : null;
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  } catch (err) {
    console.warn('⚠️ getUserLinkedCashAccountId failed:', err?.message);
    return null;
  }
}

export async function getUserLinkedCashAccountIdsMap(userIds = []) {
  const ids = [...new Set(userIds.map((id) => parseInt(id, 10)).filter((id) => Number.isFinite(id) && id > 0))];
  const map = new Map();
  if (ids.length === 0) return map;
  await ensureUserLinkedCashAccountColumn();
  try {
    const placeholders = ids.map(() => '?').join(',');
    const rows = await centralPrisma.$queryRawUnsafe(
      `SELECT user_id, linked_cash_account_id FROM users WHERE user_id IN (${placeholders})`,
      ...ids
    );
    for (const row of rows || []) {
      const uid = Number(row.user_id);
      const linked = row.linked_cash_account_id != null ? parseInt(row.linked_cash_account_id, 10) : null;
      map.set(uid, Number.isFinite(linked) && linked > 0 ? linked : null);
    }
  } catch (err) {
    console.warn('⚠️ getUserLinkedCashAccountIdsMap failed:', err?.message);
  }
  return map;
}

export async function saveUserLinkedCashAccountId(userId, linkedCashAccountId) {
  const uid = parseInt(userId, 10);
  if (!Number.isFinite(uid) || uid <= 0) return null;
  await ensureUserLinkedCashAccountColumn();
  const parsed = linkedCashAccountId != null && linkedCashAccountId !== ''
    ? parseInt(linkedCashAccountId, 10)
    : null;
  const value = Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  await centralPrisma.$executeRawUnsafe(
    `UPDATE users SET linked_cash_account_id = ? WHERE user_id = ?`,
    value,
    uid
  );
  return value;
}

/**
 * Inspects the acting user (from x-user-json header first, then explicit userId) in centralPrisma
 * and determines whether they should use the Main Company Cash Account (admin)
 * or their personal linked customer/cash account (non-admin with linked_cash_account_id).
 */
export async function getActingUserCashAccountConfig({ request = null, userId = null } = {}) {
  const reqUser = request ? parseUserFromRequest(request) : null;
  const resolvedUid = parseInt(reqUser?.user_id || userId, 10);

  if (!Number.isFinite(resolvedUid) || resolvedUid <= 0) {
    return { isAdmin: true, linkedCashAccountId: null, userId: null };
  }

  await ensureUserLinkedCashAccountColumn();

  try {
    const rows = await centralPrisma.$queryRawUnsafe(
      `SELECT user_id, role, allowed_modules, linked_cash_account_id FROM users WHERE user_id = ? LIMIT 1`,
      resolvedUid
    );
    const dbUser = rows?.[0];
    if (!dbUser) {
      return { isAdmin: true, linkedCashAccountId: null, userId: resolvedUid };
    }

    const effectiveRole = resolveStaffRole(dbUser) || String(dbUser.role || '').toUpperCase();
    const isAdmin = ADMIN_CASH_ROLES.has(effectiveRole);
    if (isAdmin) {
      return { isAdmin: true, linkedCashAccountId: null, userId: resolvedUid, role: effectiveRole };
    }

    const linkedId = dbUser.linked_cash_account_id != null ? parseInt(dbUser.linked_cash_account_id, 10) : null;
    return {
      isAdmin: false,
      linkedCashAccountId: Number.isFinite(linkedId) && linkedId > 0 ? linkedId : null,
      userId: resolvedUid,
      role: effectiveRole,
    };
  } catch (err) {
    console.warn('⚠️ getActingUserCashAccountConfig failed:', err?.message);
    return { isAdmin: true, linkedCashAccountId: null, userId: resolvedUid };
  }
}

/**
 * Resolves the Customer record to use as the Cash Account for the current request/user.
 * - Admin user → returns fallbackCashAccount (Main Company Cash Account)
 * - Non-admin with linked_cash_account_id → returns that linked Customer record from branch DB
 */
export async function resolveEffectiveCashAccount(
  branchDb,
  { request = null, userId = null, fallbackCashAccount = null } = {}
) {
  const config = await getActingUserCashAccountConfig({ request, userId });
  if (!config.isAdmin && config.linkedCashAccountId && branchDb?.customer) {
    const linked = await branchDb.customer.findUnique({
      where: { cus_id: config.linkedCashAccountId },
    });
    if (linked) {
      return linked;
    }
  }
  return fallbackCashAccount;
}

/**
 * Resolves the effective Cash Account ID when a request may pass an explicit cash account ID
 * (e.g., Expenses, HR Payroll, Finance Payments).
 * - Non-admin with linked_cash_account_id → ALWAYS resolves to their linked customer account ID (if it exists in branch DB)
 * - Admin (or unlinked user) → uses requestedAccountId (or fallbackAccountId)
 */
export async function resolveEffectiveCashAccountIdForRequest(
  branchDb,
  { request = null, userId = null, requestedAccountId = null, fallbackAccountId = null } = {}
) {
  const config = await getActingUserCashAccountConfig({ request, userId });
  if (!config.isAdmin && config.linkedCashAccountId && branchDb?.customer) {
    const linked = await branchDb.customer.findUnique({
      where: { cus_id: config.linkedCashAccountId },
      select: { cus_id: true },
    });
    if (linked) {
      return linked.cus_id;
    }
  }
  const reqId = requestedAccountId != null && requestedAccountId !== '' ? parseInt(requestedAccountId, 10) : null;
  if (Number.isFinite(reqId) && reqId > 0) return reqId;
  const fbId = fallbackAccountId != null && fallbackAccountId !== '' ? parseInt(fallbackAccountId, 10) : null;
  return Number.isFinite(fbId) && fbId > 0 ? fbId : null;
}
