import { NextResponse } from 'next/server';

// Location relatif: browser memakai domain yang sedang dibuka. req.url tidak dipakai karena di balik
// reverse proxy isinya host internal (http://localhost:3000), yang membuat redirect setelah login gagal.
export const redirectTo = (_req: Request, path: string, status = 303) =>
  new NextResponse(null, { status, headers: { Location: path } });
