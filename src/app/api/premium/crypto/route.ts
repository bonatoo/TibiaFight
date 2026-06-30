import { NextResponse } from 'next/server';

export async function POST() {
  return NextResponse.json({ error: 'Crypto checkout is not wired yet.' }, { status: 501 });
}
