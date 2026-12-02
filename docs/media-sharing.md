# Encrypted Media & Document Sharing

## Supported File Types
- Images (`image/*`), Videos (`video/*`), Audio (`audio/*`), Documents (`.pdf`, `.doc`, `.docx`, `.xls`, `.xlsx`, `.ppt`, `.pptx`, `.txt`, `.csv`, `.zip`), up to **50 MB** per upload (`media.routes.ts`).

## Client-Side Encryption Workflow
1. Client selects one or more files (`ChatWindow.tsx`).
2. `webE2ee.encryptAndUploadMedia()` reads file bytes and calls `encryptAttachmentBytes(rawBuf)` using **AES-256-GCM** with a random 32-byte `mediaKey` and 12-byte `iv`.
3. Computes `ciphertextSha256B64` over the encrypted bytes.
4. Uploads **only the encrypted `.enc` blob** via `POST /api/v1/media/upload` (with `onUploadProgress` and `AbortController` cancellation support) or S3/MinIO/R2 presigned URL (`POST /api/v1/media/presign-upload`).
5. Embeds `{ mediaId, url, fileName, mimeType, fileSize, mediaKeyB64, ivB64, ciphertextSha256B64 }` inside the E2EE message envelope.

## Client-Side Decryption, Caching & Download
- `EncryptedMediaCard` fetches the ciphertext with download progress & cancellation, verifies SHA-256 integrity, decrypts with `decryptAttachmentBytes()`, creates an in-memory `Blob` Object URL cached per `url:sha256`, and renders inline image/video/audio previews or a decrypted document download link.

## Storage Drivers (`StorageService`)
- `STORAGE_DRIVER=local`: Saves `.enc` files in `STORAGE_LOCAL_DIR` (`./uploads`), served over `/uploads`.
- `STORAGE_DRIVER=s3 | minio | r2`: Uses `@aws-sdk/client-s3` (`PutObjectCommand`, `GetObjectCommand`, `DeleteObjectCommand`) and `@aws-sdk/s3-request-presigner` (1-hour signed download URLs, 15-minute signed upload URLs), tracked via `MediaObject` in PostgreSQL.
