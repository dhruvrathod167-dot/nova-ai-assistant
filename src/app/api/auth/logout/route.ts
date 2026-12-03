import { NextRequest, NextResponse } from 'next/server';
import { AUTH_COOKIE_NAME, authCookieOptions } from '@/lib/auth';

export async function POST(request: NextRequest) {
  const response = NextResponse.json({
    detail: 'Logout successful',
    message: 'Token has been cleared.',
  });

  response.cookies.set(AUTH_COOKIE_NAME, '', authCookieOptions(request, 0));

  return response;
}
