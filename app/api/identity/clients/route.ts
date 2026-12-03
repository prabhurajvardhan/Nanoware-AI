import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAdminActor } from '@/lib/auth/server';
import { registerIdentityClient } from '@/lib/identity/store';

const bodySchema = z.object({
  name: z.string().trim().min(2).max(100),
  redirectUris: z.array(z.string().url()).min(1).max(20),
});

export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  try {
    await requireAdminActor({ requireMfa: true });
    const body = bodySchema.parse(await request.json());
    for (const uri of body.redirectUris) {
      const parsed = new URL(uri);
      if (parsed.protocol !== 'https:' && process.env.NODE_ENV === 'production') throw new Error('REDIRECT_URI_MUST_USE_HTTPS');
      if (parsed.hash) throw new Error('REDIRECT_URI_MUST_NOT_HAVE_FRAGMENT');
    }
    const clientId = await registerIdentityClient(body);
    return NextResponse.json({ clientId, name: body.name, redirectUris: body.redirectUris }, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) return NextResponse.json({ error: 'Invalid client registration.' }, { status: 400 });
    if (error instanceof Error && error.message.startsWith('REDIRECT_URI_')) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }
}
