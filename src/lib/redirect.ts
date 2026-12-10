import { NextResponse } from 'next/server';

// Di balik reverse proxy req.url berisi host internal (mis. localhost:3000), jadi pakai URL publik bila diset.
export const redirectTo = (req: Request, path: string, status = 303) =>
  NextResponse.redirect(new URL(path, process.env.NEXT_PUBLIC_APP_URL || req.url), status);
