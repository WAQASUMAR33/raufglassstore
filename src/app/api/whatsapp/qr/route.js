import { NextResponse } from 'next/server';
import { getLocalWhatsAppQr } from '@/lib/whatsapp-service';

export async function GET() {
  try {
    const qr = await getLocalWhatsAppQr();
    return NextResponse.json({ success: true, ...qr });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err.message || 'Failed to fetch WhatsApp QR code' },
      { status: 500 }
    );
  }
}
