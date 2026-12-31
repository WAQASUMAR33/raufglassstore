import crypto from 'node:crypto';
import { NextResponse } from 'next/server';

const EXPECTED_PASSWORD = process.env.WHATSAPP_SETTINGS_PASSWORD || '786Ninja@';

function safeCompare(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export async function POST(req) {
  try {
    const body = await req.json().catch(() => ({}));
    const password = String(body?.password ?? '');
    if (!password) {
      return NextResponse.json({ success: false, error: 'Password is required' }, { status: 400 });
    }
    if (!safeCompare(password, EXPECTED_PASSWORD)) {
      return NextResponse.json({ success: false, error: 'Incorrect password' }, { status: 401 });
    }
    return NextResponse.json({ success: true });
  } catch (err) {
    return NextResponse.json({ success: false, error: err?.message || 'Verification failed' }, { status: 500 });
  }
}
