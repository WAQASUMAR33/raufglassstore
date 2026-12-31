import { NextResponse } from 'next/server';
import { logoutLocalWhatsApp } from '@/lib/whatsapp-service';

export async function POST() {
  try {
    const result = await logoutLocalWhatsApp();
    return NextResponse.json({ success: true, ...result });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to unlink WhatsApp session' },
      { status: 500 }
    );
  }
}
