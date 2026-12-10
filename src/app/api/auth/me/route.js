import { NextResponse } from 'next/server';
import { centralPrisma } from '@/lib/prisma';
import { parseUserFromRequest } from '@/lib/branch-server';
import { normalizeUserForClient } from '@/lib/user-role';
import { getUserLinkedCashAccountId } from '@/lib/user-cash-account-server';

/**
 * GET /api/auth/me — returns the latest role, allowed_modules, and linked_cash_account_id
 * for the currently signed-in user so localStorage stays in sync if an admin updates their account.
 */
export async function GET(request) {
  const actor = parseUserFromRequest(request);
  const userId = parseInt(actor?.user_id, 10);
  if (!Number.isFinite(userId) || userId <= 0) {
    return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  }

  try {
    const user = await centralPrisma.users.findUnique({
      where: { user_id: userId },
      select: {
        user_id: true,
        full_name: true,
        email: true,
        role: true,
        status: true,
        branch_id: true,
        is_verified: true,
        fingerprint_enrolled: true,
        allowed_modules: true,
        branch: {
          select: {
            branch_id: true,
            branch_code: true,
            branch_name: true,
            status: true,
          },
        },
      },
    });

    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    const linkedCashAccountId = await getUserLinkedCashAccountId(user.user_id);
    const clientUser = normalizeUserForClient({
      ...user,
      linked_cash_account_id: linkedCashAccountId,
    });

    return NextResponse.json({ user: clientUser });
  } catch (err) {
    console.error('GET /api/auth/me error:', err);
    return NextResponse.json({ error: 'Failed to load user profile' }, { status: 500 });
  }
}
