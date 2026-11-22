import fs from 'fs';
import path from 'path';
import { env } from '../config/env.js';

export interface UploadedFileMetadata {
  url: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
}

export class StorageService {
  private localDir: string;

  constructor() {
    this.localDir = path.resolve(process.cwd(), env.STORAGE_LOCAL_DIR);
    if (!fs.existsSync(this.localDir)) {
      fs.mkdirSync(this.localDir, { recursive: true });
    }
  }

  async saveFile(
    fileName: string,
    buffer: Buffer,
    mimeType: string
  ): Promise<UploadedFileMetadata> {
    const ext = path.extname(fileName) || '';
    const uniqueName = `${Date.now()}_${Math.random().toString(36).substring(2, 9)}${ext}`;
    const filePath = path.join(this.localDir, uniqueName);

    await fs.promises.writeFile(filePath, buffer);

    return {
      url: `/uploads/${uniqueName}`,
      fileName,
      fileSize: buffer.length,
      mimeType,
    };
  }

  async deleteFile(fileUrl: string): Promise<boolean> {
    try {
      const fileName = path.basename(fileUrl);
      const filePath = path.join(this.localDir, fileName);
      if (fs.existsSync(filePath)) {
        await fs.promises.unlink(filePath);
        return true;
      }
      return false;
    } catch (err) {
      console.error(`Error deleting file ${fileUrl}:`, err);
      return false;
    }
  }

  // Purge multiple media files (for Master Account Deletion)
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

