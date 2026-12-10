import { resolveStaffRole } from './user-role';

/**
 * Roles that always operate against the Main Company Cash Account.
 * Non-admin roles (e.g. ACCOUNTANT, SALESMAN) use their linked customer/cash account when configured.
 */
export const ADMIN_CASH_ROLES = new Set([
  'ADMIN',
  'BRANCH_SUPER_ADMIN',
  'SUPER_ADMIN',
  'HQ_SUPER_ADMIN',
]);

/** Roles that can have a linked Customer / Cash Account configured in User Management. */
export const LINKABLE_CASH_ACCOUNT_ROLES = new Set(['ACCOUNTANT', 'SALESMAN']);

export function canLinkCustomerCashAccount(role) {
  return LINKABLE_CASH_ACCOUNT_ROLES.has(String(role || '').toUpperCase());
}

export function isAdminRoleForCash(user) {
  if (!user) return true;
  const effectiveRole = resolveStaffRole(user) || String(user.role || '').toUpperCase();
  return ADMIN_CASH_ROLES.has(effectiveRole);
}

export function getStoredSessionUser() {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem('user');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function getLinkedCashAccountId(user = null) {
  const effectiveUser = user || getStoredSessionUser();
  if (!effectiveUser || isAdminRoleForCash(effectiveUser)) return null;
  const id = parseInt(effectiveUser.linked_cash_account_id, 10);
  return Number.isFinite(id) && id > 0 ? id : null;
}

export function isUsingLinkedUserCashAccount(user = null) {
  return getLinkedCashAccountId(user) !== null;
}

function getCategoryTitle(customer, customerCategories = []) {
  const direct = customer?.customer_category?.cus_cat_title;
  if (direct) return String(direct).toLowerCase();
  if (customer?.cus_category && Array.isArray(customerCategories) && customerCategories.length > 0) {
    const cat = customerCategories.find((c) => Number(c.cus_cat_id) === Number(customer.cus_category));
    if (cat?.cus_cat_title) return String(cat.cus_cat_title).toLowerCase();
  }
  return '';
}

function isExcludedCashName(lowerName) {
  return (
    lowerName.includes('cash sales') ||
    lowerName.includes('cash sale') ||
    lowerName.includes('cash purchase') ||
    lowerName.includes('bank')
  );
}

/** Find the Main Company Cash Account from a list of customers. */
export function findMainCashAccount(customers = [], customerCategories = []) {
  if (!Array.isArray(customers) || customers.length === 0) return null;

  const exact = customers.find(
    (c) => String(c?.cus_name || '').trim().toLowerCase() === 'cash account'
  );
  if (exact) return exact;

  const byCategoryExact = customers.find((c) => {
    const catTitle = getCategoryTitle(c, customerCategories);
    const lowerName = String(c?.cus_name || '').trim().toLowerCase();
    return catTitle === 'cash account' && !isExcludedCashName(lowerName);
  });
  if (byCategoryExact) return byCategoryExact;

  const byCategory = customers.find((c) => {
    const catTitle = getCategoryTitle(c, customerCategories);
    const lowerName = String(c?.cus_name || '').trim().toLowerCase();
    return catTitle.includes('cash') && !catTitle.includes('bank') && !isExcludedCashName(lowerName);
  });
  if (byCategory) return byCategory;

  return (
    customers.find((c) => {
      const lowerName = String(c?.cus_name || '').trim().toLowerCase();
      return lowerName.includes('cash') && !isExcludedCashName(lowerName);
    }) || null
  );
}

/**
 * Resolve the single effective Cash Account for the current user:
 * - Admin roles → Main Company Cash Account
 * - Non-admin with linked_cash_account_id → that linked Customer account (fallback: Main Cash Account)
 */
export function resolveCashAccountForUser(customers = [], user = null, customerCategories = []) {
  if (!Array.isArray(customers) || customers.length === 0) return null;
  const linkedId = getLinkedCashAccountId(user);
  if (linkedId) {
    const linked = customers.find((c) => Number(c?.cus_id) === linkedId);
    if (linked) return linked;
  }
  return findMainCashAccount(customers, customerCategories);
}

/**
 * Resolve the selectable Cash Accounts list for dropdowns (Expenses, HR Salary, Finance Debit/Credit):
 * - Non-admin with linked_cash_account_id → [linkedAccount]
 * - Admin (or unlinked user) → standard Cash Accounts list with Main Company Cash Account first
 */
export function getEffectiveCashAccountsList(customers = [], user = null, customerCategories = []) {
  if (!Array.isArray(customers) || customers.length === 0) return [];
  const linkedId = getLinkedCashAccountId(user);
  if (linkedId) {
    const linked = customers.find((c) => Number(c?.cus_id) === linkedId);
    if (linked) return [linked];
  }

  const cashOnly = customers.filter((c) => {
    const lowerName = String(c?.cus_name || '').trim().toLowerCase();
    const catTitle = getCategoryTitle(c, customerCategories);
    if (catTitle.includes('bank') || lowerName.includes('bank')) return false;
    if (lowerName.includes('cash sales') || lowerName.includes('cash sale') || lowerName.includes('cash purchase')) {
      return false;
    }
    return catTitle.includes('cash') || lowerName.includes('cash');
  });

  // Sort Main Company "Cash Account" first so cashAccounts[0] is always the main company cash account
  return [...cashOnly].sort((a, b) => {
    const aExact = String(a?.cus_name || '').trim().toLowerCase() === 'cash account' ? 0 : 1;
    const bExact = String(b?.cus_name || '').trim().toLowerCase() === 'cash account' ? 0 : 1;
    if (aExact !== bExact) return aExact - bExact;
    return String(a?.cus_name || '').localeCompare(String(b?.cus_name || ''));
  });
}
