import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { createRequire } from 'module';

const repoRoot = path.resolve(import.meta.dirname, '..');
const backendRequire = createRequire(path.join(repoRoot, 'backend/package.json'));
const dotenv = backendRequire('dotenv');
const {
  S3Client,
  PutObjectCommand,
  HeadObjectCommand,
  CopyObjectCommand,
  CreateMultipartUploadCommand,
  UploadPartCommand,
  CompleteMultipartUploadCommand,
  AbortMultipartUploadCommand,
} = backendRequire('@aws-sdk/client-s3');
const { PrismaClient } = backendRequire('@prisma/client');

for (const envPath of [
  path.join(repoRoot, '.env'),
  path.join(repoRoot, '.env.local'),
  path.join(repoRoot, 'backend/.env'),
]) {
  if (fs.existsSync(envPath)) {
    dotenv.config({ path: envPath, override: false });
  }
}

function readGradleVersionDefaults() {
  const gradlePath = path.join(repoRoot, 'apps/mobile/android/app/build.gradle');
  if (!fs.existsSync(gradlePath)) {
    return { versionName: '1.0.0', versionCode: 1 };
  }
  const content = fs.readFileSync(gradlePath, 'utf8');
  const codeMatch = content.match(/versionCode\s+(\d+)/);
  const nameMatch = content.match(/versionName\s+["']([^"']+)["']/);
  return {
    versionCode: codeMatch ? Number(codeMatch[1]) : 1,
    versionName: nameMatch ? nameMatch[1] : '1.0.0',
  };
}

function parseCliArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (!token.startsWith('--')) {
      args._.push(token);
      continue;
    }
    const key = token.slice(2);
    if (key === 'mandatory' || key === 'no-notify' || key === 'skip-upload') {
      args[key] = true;
      continue;
    }
    const val = argv[i + 1];
    if (val !== undefined && !val.startsWith('--')) {
      args[key] = val;
      i++;
    } else {
      args[key] = 'true';
    }
  }
  return args;
}

const defaults = readGradleVersionDefaults();
const cli = parseCliArgs(process.argv.slice(2));

const defaultApkPath = path.join(
  repoRoot,
  'apps/mobile/android/app/build/outputs/apk/release/app-release.apk'
);
const apkPath = cli._[0] ? path.resolve(cli._[0]) : defaultApkPath;
const versionName = cli.version || process.env.APK_VERSION || defaults.versionName;
const versionCode = Number(cli.code || process.env.APK_VERSION_CODE || defaults.versionCode);
const fileName = `zookd-messenger-v${versionName}-b${versionCode}.apk`;
const versionedKey = `releases/android/${fileName}`;
const latestKey = 'releases/zookd-messenger-latest.apk';

const features = (
  cli.features ||
  process.env.APK_FEATURES ||
  'F-Droid style automatic in-app Android self-updater\nUnlimited API request throughput\nLive voice calling stability & native notifications'
)
  .split(/\r?\n|\|/)
  .map((s) => s.trim())
  .filter(Boolean);

const fixes = (
  cli.fixes ||
  process.env.APK_FIXES ||
  'Removed restrictive API rate limiting\nEnhanced WebRTC calling error handling and custom dialogs'
)
  .split(/\r?\n|\|/)
  .map((s) => s.trim())
  .filter(Boolean);

const releaseTitle =
  cli.title || process.env.APK_RELEASE_TITLE || `Zookd Messenger v${versionName}`;
const releaseNotes =
  cli.notes ||
  process.env.APK_RELEASE_NOTES ||
  `Android release v${versionName} (Build ${versionCode}) hosted on Neon DB & Neon Object Storage.`;
const isMandatory = Boolean(cli.mandatory || process.env.APK_MANDATORY === 'true');
const shouldNotify = !cli['no-notify'];
const skipUpload = Boolean(cli['skip-upload']);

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
  console.error(
    '❌ Neon Object Storage credentials (AWS_ENDPOINT_URL_S3, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY) are missing.'
  );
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

async function uploadMultipartToKey(s3, key, filePath, size, sha256) {
  const partSize = 5 * 1024 * 1024; // 5 MB minimum S3 part size for slow-link reliability
  if (size <= partSize) {
    const body = fs.readFileSync(filePath);
    await s3.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: body,
        ContentLength: size,
        ContentType: 'application/vnd.android.package-archive',
        Metadata: {
          version: versionName,
          versioncode: String(versionCode),
          sha256,
        },
      })
    );
    return;
  }

  const createRes = await s3.send(
    new CreateMultipartUploadCommand({
      Bucket: bucket,
      Key: key,
      ContentType: 'application/vnd.android.package-archive',
      Metadata: {
        version: versionName,
        versioncode: String(versionCode),
        sha256,
      },
    })
  );
  const uploadId = createRes.UploadId;
  const totalParts = Math.ceil(size / partSize);
  const parts = [];
  const fd = fs.openSync(filePath, 'r');

  try {
    for (let partNumber = 1; partNumber <= totalParts; partNumber++) {
      const start = (partNumber - 1) * partSize;
      const chunkLen = Math.min(partSize, size - start);
      const buffer = Buffer.allocUnsafe(chunkLen);
      fs.readSync(fd, buffer, 0, chunkLen, start);

      let etag;
      for (let attempt = 1; attempt <= 5; attempt++) {
        try {
          const res = await s3.send(
            new UploadPartCommand({
              Bucket: bucket,
              Key: key,
              UploadId: uploadId,
              PartNumber: partNumber,
              Body: buffer,
              ContentLength: chunkLen,
            }),
            { abortSignal: AbortSignal.timeout(300000) }
          );
          etag = res.ETag;
          break;
        } catch (err) {
          if (attempt === 5) throw err;
          console.log(`⚠️ Retrying part ${partNumber}/${totalParts} (attempt ${attempt + 1})...`);
        }
      }

      parts.push({ PartNumber: partNumber, ETag: etag });
      const pct = Math.round((partNumber / totalParts) * 100);
      console.log(`   ↳ Uploaded part ${partNumber}/${totalParts} (${pct}%)`);
    }

    await s3.send(
      new CompleteMultipartUploadCommand({
        Bucket: bucket,
        Key: key,
        UploadId: uploadId,
        MultipartUpload: { Parts: parts },
      })
    );
  } catch (err) {
    await s3
      .send(
        new AbortMultipartUploadCommand({
          Bucket: bucket,
          Key: key,
          UploadId: uploadId,
        })
      )
      .catch(() => {});
    throw err;
  } finally {
    fs.closeSync(fd);
  }
}

async function main() {
  const stat = fs.statSync(apkPath);
  const sizeMb = (stat.size / (1024 * 1024)).toFixed(1);
  console.log(`📦 Hashing APK v${versionName} (Build ${versionCode}, ${sizeMb} MB): ${apkPath}`);
  const sha256 = await computeSha256(apkPath);
  console.log(`🔒 SHA-256: ${sha256}`);

  const s3 = new S3Client({
    region,
    endpoint,
    forcePathStyle: true,
    credentials: { accessKeyId, secretAccessKey },
  });

  if (!skipUpload) {
    console.log(`☁️ Uploading versioned APK to Neon bucket="${bucket}" key="${versionedKey}"...`);
    await uploadMultipartToKey(s3, versionedKey, apkPath, stat.size, sha256);

    console.log(`☁️ Mirroring latest APK alias to key="${latestKey}" via server-side CopyObject...`);
    try {
      await s3.send(
        new CopyObjectCommand({
          Bucket: bucket,
          Key: latestKey,
          CopySource: `${bucket}/${versionedKey}`,
          ContentType: 'application/vnd.android.package-archive',
          MetadataDirective: 'REPLACE',
          Metadata: {
            version: versionName,
            versioncode: String(versionCode),
            sha256,
          },
        })
      );
    } catch {
      console.log('   ↳ CopyObject unsupported, uploading alias directly...');
      await uploadMultipartToKey(s3, latestKey, apkPath, stat.size, sha256);
    }
  } else {
    console.log(`⏭️  Skipping binary upload (--skip-upload); verifying existing Neon object "${versionedKey}"...`);
  }

  const head = await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: versionedKey }));
  console.log(
    `✅ Uploaded binary! Remote size=${((head.ContentLength || 0) / (1024 * 1024)).toFixed(1)} MB`
  );

  if (process.env.DATABASE_URL) {
    const upsertNotificationsForRelease = async (releaseId) => {
      if (!shouldNotify) return;
      const summary = features[0] || fixes[0] || releaseNotes;
      const notifTitle = `Update Available: Zookd v${versionName}`;
      const notifBody = `${releaseTitle} — ${summary}`.slice(0, 200);
      const dataJson = JSON.stringify({
        type: 'APP_UPDATE',
        releaseId,
        versionName,
        versionCode,
        isMandatory,
        url: '/(tabs)/settings?page=updates',
      });
      return { notifTitle, notifBody, dataJson };
    };

    const neonHttpQuery = async (query, params = []) => {
      const parsed = new URL(process.env.DATABASE_URL);
      const sqlUrl = `https://${parsed.hostname}/sql`;
      const resp = await fetch(sqlUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Neon-Connection-String': process.env.DATABASE_URL,
        },
        body: JSON.stringify({ query, params }),
      });
      if (!resp.ok) {
        const txt = await resp.text().catch(() => '');
        throw new Error(`Neon HTTP SQL ${resp.status}: ${txt}`);
      }
      return resp.json();
    };

    const prisma = new PrismaClient();
    let syncedViaHttp = false;
    try {
      const release = await prisma.appRelease.upsert({
        where: {
          platform_versionCode: {
            platform: 'ANDROID',
            versionCode,
          },
        },
        update: {
          versionName,
          storageKey: versionedKey,
          fileName,
          fileSize: Number(stat.size),
          sha256,
          releaseTitle,
          features,
          fixes,
          releaseNotes,
          isMandatory,
          isPublished: true,
          publishedAt: new Date(),
        },
        create: {
          platform: 'ANDROID',
          versionName,
          versionCode,
          storageKey: versionedKey,
          fileName,
          fileSize: Number(stat.size),
          sha256,
          releaseTitle,
          features,
          fixes,
          releaseNotes,
          isMandatory,
          isPublished: true,
          publishedAt: new Date(),
        },
      });
      console.log(`🗄️  Neon Postgres AppRelease synced: id=${release.id} v${versionName} (code ${versionCode})`);

      if (shouldNotify) {
        const users = await prisma.user.findMany({
          where: { isSuspended: false },
          select: { id: true },
        });
        const meta = await upsertNotificationsForRelease(release.id);

        let inserted = 0;
        for (const u of users) {
          const dedupeKey = `app-update-${release.id}-v${versionCode}-${u.id}`;
          await prisma.notification
            .upsert({
              where: {
                recipientId_dedupeKey: {
                  recipientId: u.id,
                  dedupeKey,
                },
              },
              update: {},
              create: {
                recipientId: u.id,
                category: 'SYSTEM',
                type: 'APP_UPDATE',
                title: meta.notifTitle,
                body: meta.notifBody,
                referenceId: release.id,
                dedupeKey,
                data: {
                  type: 'APP_UPDATE',
                  releaseId: release.id,
                  versionName,
                  versionCode,
                  isMandatory,
                  url: '/(tabs)/settings?page=updates',
                },
              },
            })
            .then(() => {
              inserted++;
            })
            .catch(() => {});
        }
        console.log(`🔔 Synced APP_UPDATE notifications for ${inserted}/${users.length} users in Neon DB.`);
      }
    } catch (prismaErr) {
      console.warn('⚠️ Direct Postgres (5432) unreachable, syncing via Neon HTTPS /sql API...');
      const releaseId = crypto.randomUUID();
      const res = await neonHttpQuery(
        `INSERT INTO "AppRelease" ("id","platform","versionName","versionCode","storageKey","fileName","fileSize","sha256","releaseTitle","features","fixes","releaseNotes","isMandatory","isPublished","publishedAt","createdAt","updatedAt")
         VALUES ($1::uuid,'ANDROID',$2,$3,$4,$5,$6,$7,$8,$9::text[],$10::text[],$11,$12,true,NOW(),NOW(),NOW())
         ON CONFLICT ("platform","versionCode") DO UPDATE SET
           "versionName"=EXCLUDED."versionName",
           "storageKey"=EXCLUDED."storageKey",
           "fileName"=EXCLUDED."fileName",
           "fileSize"=EXCLUDED."fileSize",
           "sha256"=EXCLUDED."sha256",
           "releaseTitle"=EXCLUDED."releaseTitle",
           "features"=EXCLUDED."features",
           "fixes"=EXCLUDED."fixes",
           "releaseNotes"=EXCLUDED."releaseNotes",
           "isMandatory"=EXCLUDED."isMandatory",
           "isPublished"=true,
           "publishedAt"=NOW(),
           "updatedAt"=NOW()
         RETURNING "id";`,
        [
          releaseId,
          versionName,
          versionCode,
          versionedKey,
          fileName,
          Number(stat.size),
          sha256,
          releaseTitle,
          features,
          fixes,
          releaseNotes,
          isMandatory,
        ]
      );
      const savedId = res?.rows?.[0]?.id || releaseId;
      console.log(`🗄️  Neon Postgres AppRelease synced via HTTPS: id=${savedId} v${versionName} (code ${versionCode})`);

      if (shouldNotify) {
        const usersRes = await neonHttpQuery(`SELECT "id" FROM "User" WHERE "isSuspended" = false;`);
        const userRows = usersRes?.rows || [];
        const meta = await upsertNotificationsForRelease(savedId);
        let inserted = 0;
        for (const u of userRows) {
          const dedupeKey = `app-update-${savedId}-v${versionCode}-${u.id}`;
          await neonHttpQuery(
            `INSERT INTO "Notification" ("id","recipientId","category","type","title","body","data","referenceId","dedupeKey","isRead","createdAt")
             VALUES ($1::uuid,$2::uuid,'SYSTEM','APP_UPDATE',$3,$4,$5::jsonb,$6,$7,false,NOW())
             ON CONFLICT ("recipientId","dedupeKey") DO NOTHING;`,
            [crypto.randomUUID(), u.id, meta.notifTitle, meta.notifBody, meta.dataJson, savedId, dedupeKey]
          )
            .then(() => {
              inserted++;
            })
            .catch(() => {});
        }
        console.log(`🔔 Synced APP_UPDATE notifications for ${inserted}/${userRows.length} users via Neon HTTPS.`);
      }
      syncedViaHttp = true;
      if (!syncedViaHttp) throw prismaErr;
    } finally {
      await prisma.$disconnect().catch(() => {});
    }
  } else {
    console.warn('⚠️ DATABASE_URL missing — skipped Neon Postgres AppRelease upsert.');
  }
}

main().catch((err) => {
  console.error('❌ Upload failed:', err?.message || err);
  process.exit(1);
});
