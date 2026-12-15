import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { createRequire } from 'module';

const repoRoot = path.resolve(import.meta.dirname, '..');
const backendRequire = createRequire(path.join(repoRoot, 'backend/package.json'));
const dotenv = backendRequire('dotenv');
const { S3Client, PutObjectCommand, HeadObjectCommand } = backendRequire('@aws-sdk/client-s3');
for (const envPath of [
  path.join(repoRoot, '.env'),
  path.join(repoRoot, '.env.local'),
  path.join(repoRoot, 'backend/.env'),
]) {
  if (fs.existsSync(envPath)) {
    dotenv.config({ path: envPath, override: false });
  }
}

const defaultApkPath = path.join(
  repoRoot,
  'apps/mobile/android/app/build/outputs/apk/release/app-release.apk'
);
const apkPath = process.argv[2] ? path.resolve(process.argv[2]) : defaultApkPath;
const version = process.env.APK_VERSION || process.env.NEXT_PUBLIC_APK_VERSION || '1.0.0';
const storageKey = 'releases/zookd-messenger-latest.apk';

if (!fs.existsSync(apkPath)) {
  console.error(`❌ APK not found at: ${apkPath}`);
  process.exit(1);
}

const endpoint = process.env.AWS_ENDPOINT_URL_S3 || process.env.S3_ENDPOINT;
const accessKeyId = process.env.AWS_ACCESS_KEY_ID || process.env.S3_ACCESS_KEY_ID;
const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY || process.env.S3_SECRET_ACCESS_KEY;
const region = process.env.AWS_REGION || process.env.S3_REGION || 'ap-southeast-1';
const bucket = process.env.S3_BUCKET || 'uploads';

if (!endpoint || !accessKeyId || !secretAccessKey) {
  console.error('❌ Neon Object Storage credentials (AWS_ENDPOINT_URL_S3, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY) are missing.');
  process.exit(1);
}

async function computeSha256(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

async function main() {
  const stat = fs.statSync(apkPath);
  const sizeMb = (stat.size / (1024 * 1024)).toFixed(1);
  console.log(`📦 Hashing APK (${sizeMb} MB): ${apkPath}`);
  const sha256 = await computeSha256(apkPath);
  console.log(`🔒 SHA-256: ${sha256}`);

  const s3 = new S3Client({
    region,
    endpoint,
    forcePathStyle: true,
    credentials: { accessKeyId, secretAccessKey },
  });

  console.log(`☁️ Uploading to Neon Object Storage bucket="${bucket}" key="${storageKey}"...`);
  const bodyStream = fs.createReadStream(apkPath);

  await s3.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: storageKey,
      Body: bodyStream,
      ContentLength: stat.size,
      ContentType: 'application/vnd.android.package-archive',
      Metadata: {
        version,
        sha256,
      },
    })
  );

  const head = await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: storageKey }));
  console.log(
    `✅ Uploaded successfully! Remote size=${((head.ContentLength || 0) / (1024 * 1024)).toFixed(1)} MB`
  );
}

main().catch((err) => {
  console.error('❌ Upload failed:', err?.message || err);
  process.exit(1);
});
