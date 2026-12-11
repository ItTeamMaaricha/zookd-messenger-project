import fs from 'fs';
import path from 'path';
import { NextResponse } from 'next/server';
import { siteConfig } from '@/config/site';

export async function GET() {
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

  return NextResponse.json(
    {
      success: false,
      message:
        'APK binary not yet uploaded to public/downloads/zookd-messenger-latest.apk. Configure NEXT_PUBLIC_APK_DOWNLOAD_URL or place your EAS/release APK in public/downloads/.',
    },
    { status: 404 }
  );
}
