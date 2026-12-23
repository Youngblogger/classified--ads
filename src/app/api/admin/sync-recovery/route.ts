import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  return NextResponse.json({ data: [], total: 0, page: 1, limit: 50 });
}

export async function POST(request: NextRequest) {
  return NextResponse.json({ success: true, message: 'Sync recovery not applicable in local mode' });
}

export async function DELETE(request: NextRequest) {
  return NextResponse.json({ success: true, message: 'Sync recovery not applicable in local mode' });
}
