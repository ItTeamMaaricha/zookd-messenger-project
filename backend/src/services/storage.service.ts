import fs from 'fs';
import path from 'path';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { env } from '../config/env.js';
import { prisma } from '../database/prisma.js';
import { mediaUploadsTotal, mediaUploadFailuresTotal } from './metrics.service.js';

export interface UploadedFileMetadata {
  mediaId?: string;
  url: string;
  storageKey: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  isEncrypted: boolean;
  ciphertextSha256?: string | null;
}

export class StorageService {
  private localDir: string;
  private s3Client: S3Client | null = null;

  constructor() {
    this.localDir = path.resolve(process.cwd(), env.STORAGE_LOCAL_DIR);
    if (!fs.existsSync(this.localDir)) {
      fs.mkdirSync(this.localDir, { recursive: true });
    }

    if (env.STORAGE_DRIVER !== 'local' && env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY) {
      this.s3Client = new S3Client({
        region: env.S3_REGION,
        endpoint: env.S3_ENDPOINT || undefined,
        forcePathStyle: env.STORAGE_DRIVER === 'minio' || env.STORAGE_DRIVER === 'r2',
        credentials: {
          accessKeyId: env.S3_ACCESS_KEY_ID,
          secretAccessKey: env.S3_SECRET_ACCESS_KEY,
        },
      });
    }
  }

  async saveFile(
    fileName: string,
    buffer: Buffer,
    mimeType: string,
    options?: {
      uploaderId?: string;
      conversationId?: string | null;
      isEncrypted?: boolean;
      ciphertextSha256?: string | null;
    }
  ): Promise<UploadedFileMetadata> {
    const ext = path.extname(fileName) || '';
    const safeExt = options?.isEncrypted ? '.enc' : ext;
    const uniqueName = `${Date.now()}_${Math.random().toString(36).substring(2, 9)}${safeExt}`;
    const storageKey = `media/${uniqueName}`;
    const isEncrypted = options?.isEncrypted ?? false;

    try {
      let url = `/uploads/${uniqueName}`;

      if (this.s3Client && env.STORAGE_DRIVER !== 'local') {
        await this.s3Client.send(
          new PutObjectCommand({
            Bucket: env.S3_BUCKET,
            Key: storageKey,
            Body: buffer,
            ContentType: isEncrypted ? 'application/octet-stream' : mimeType,
          })
        );
        url = await this.getDownloadUrl(storageKey);
      } else {
        const filePath = path.join(this.localDir, uniqueName);
        await fs.promises.writeFile(filePath, buffer);
      }

      let mediaId: string | undefined;
      if (options?.uploaderId) {
        const retentionUntil =
          env.MEDIA_RETENTION_DAYS > 0
            ? new Date(Date.now() + env.MEDIA_RETENTION_DAYS * 86400 * 1000)
            : null;

        const mediaObj = await prisma.mediaObject.create({
          data: {
            uploaderId: options.uploaderId,
            conversationId: options.conversationId || null,
            storageDriver: this.s3Client ? env.STORAGE_DRIVER : 'local',
            storageKey,
            url,
            fileName,
            mimeType,
            fileSize: buffer.length,
            isEncrypted,
            ciphertextSha256: options.ciphertextSha256 || null,
            retentionUntil,
          },
        });
        mediaId = mediaObj.id;
      }

      mediaUploadsTotal.inc({
        driver: this.s3Client ? env.STORAGE_DRIVER : 'local',
        encrypted: String(isEncrypted),
      });

      return {
        mediaId,
        url,
        storageKey,
        fileName,
        fileSize: buffer.length,
        mimeType,
        isEncrypted,
        ciphertextSha256: options?.ciphertextSha256 || null,
      };
    } catch (err) {
      mediaUploadFailuresTotal.inc();
      throw err;
    }
  }

  async createPresignedUploadUrl(
    fileName: string,
    mimeType: string,
    isEncrypted = true
  ): Promise<{ uploadUrl: string; storageKey: string; driver: string } | null> {
    if (!this.s3Client || env.STORAGE_DRIVER === 'local') {
      return null;
    }

    const storageKey = `media/${Date.now()}_${Math.random().toString(36).substring(2, 9)}${isEncrypted ? '.enc' : path.extname(fileName)}`;
    const command = new PutObjectCommand({
      Bucket: env.S3_BUCKET,
      Key: storageKey,
      ContentType: isEncrypted ? 'application/octet-stream' : mimeType,
    });
    const uploadUrl = await getSignedUrl(this.s3Client, command, { expiresIn: 900 });
    return { uploadUrl, storageKey, driver: env.STORAGE_DRIVER };
  }

  async getDownloadUrl(storageKeyOrUrl: string): Promise<string> {
    if (!this.s3Client || env.STORAGE_DRIVER === 'local') {
      return storageKeyOrUrl.startsWith('/uploads/')
        ? storageKeyOrUrl
        : `/uploads/${path.basename(storageKeyOrUrl)}`;
    }

    const command = new GetObjectCommand({
      Bucket: env.S3_BUCKET,
      Key: storageKeyOrUrl,
    });
    return getSignedUrl(this.s3Client, command, { expiresIn: 3600 });
  }

  async deleteFile(fileUrlOrKey: string): Promise<boolean> {
    try {
      if (this.s3Client && env.STORAGE_DRIVER !== 'local' && !fileUrlOrKey.startsWith('/uploads/')) {
        await this.s3Client.send(
          new DeleteObjectCommand({
            Bucket: env.S3_BUCKET,
            Key: fileUrlOrKey,
          })
        );
        return true;
      }

      const fileName = path.basename(fileUrlOrKey.split('?')[0]);
      const filePath = path.join(this.localDir, fileName);
      if (fs.existsSync(filePath)) {
        await fs.promises.unlink(filePath);
        return true;
      }
      return false;
    } catch (err) {
      console.error(`Error deleting file ${fileUrlOrKey}:`, err);
      return false;
    }
  }

  async deleteMultipleFiles(fileUrls: string[]): Promise<number> {
    let deleted = 0;
    for (const url of fileUrls) {
      if (url && (await this.deleteFile(url))) {
        deleted++;
      }
    }
    return deleted;
  }
}

export const storageService = new StorageService();
