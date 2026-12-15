import fs from 'fs';
import path from 'path';
import { NextResponse } from 'next/server';
import { siteConfig } from '@/config/site';

export async function GET() {
  const configuredUrl = process.env.NEXT_PUBLIC_APK_DOWNLOAD_URL;
  if (configuredUrl && /^https?:\/\//i.test(configuredUrl)) {
    return NextResponse.redirect(configuredUrl, { status: 302 });
  }

  const apkPath = path.resolve(process.cwd(), 'public/downloads/zookd-messenger-latest.apk');
  if (fs.existsSync(apkPath)) {
    const fileBuffer = fs.readFileSync(apkPath);
    return new NextResponse(fileBuffer, {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.android.package-archive',
        'Content-Disposition': `attachment; filename="zookd-messenger-v${siteConfig.apkVersion}.apk"`,
        'Content-Length': String(fileBuffer.length),
      },
    });
  }

  const backendDownloadUrl = `${siteConfig.apiUrl.replace(/\/+$/, '')}/api/v1/releases/apk/download`;
  return NextResponse.redirect(backendDownloadUrl, { status: 302 });
}
