import { NextRequest, NextResponse } from 'next/server';
import { getReceiptSignedUrl } from '@/lib/supabase';

export async function GET(req: NextRequest) {
  const path = req.nextUrl.searchParams.get('path');
  if (!path) {
    return NextResponse.json({ error: 'path required' }, { status: 400 });
  }
  try {
    const url = await getReceiptSignedUrl(path);
    if (!url) {
      return NextResponse.json({ error: 'Failed to generate signed URL' }, { status: 500 });
    }
    return NextResponse.json({ url });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
