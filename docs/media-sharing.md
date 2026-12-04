# Encrypted Media & Document Sharing

## Supported File Types
- Images (`image/*`), Videos (`video/*` including `.mp4`, `.mov`, `.webm`, `.mkv`, `.avi`, `.m4v`, `.3gp`), Audio (`audio/*` including `.mp3`, `.wav`, `.m4a`, `.ogg`, `.aac`, `.flac`, `.opus`), Documents (`.pdf`, `.doc`, `.docx`, `.xls`, `.xlsx`, `.ppt`, `.pptx`, `.txt`, `.csv`, `.zip`), up to **50 MB** per upload (`media.routes.ts`).

## Client-Side Encryption & Adaptive Fallback Workflow
1. Client selects one or more files via the Paperclip picker (or **Drag-and-Drop** on Web; or **Audio / Video / Photo / Document** sheet on Mobile) and resolves the MIME type (with extension inference via `inferMimeType()`).
2. `webE2ee.hasRemotePeerDevices()` checks whether at least one remote participant device has active E2EE prekey bundles:
   - **Encrypted path (`canEncrypt === true`)**: `webE2ee.encryptAndUploadMedia()` encrypts bytes client-side with **AES-256-GCM** (random 32-byte `mediaKey` + 12-byte `iv`), computes `ciphertextSha256B64`, uploads the `.enc` blob via `POST /api/v1/media/upload` (or S3/MinIO/R2 presigned URL), and embeds the decryption pointer in the E2EE envelope.
   - **Plain fallback path (`canEncrypt === false`)**: When a recipient has not registered an active E2EE device yet (e.g., all remote devices are revoked/unregistered), `webE2ee.uploadPlainMedia()` uploads the unencrypted file (`mediaEncrypted: false`) so both sender and recipient can still preview and download it directly.

## Client-Side Rendering, Decryption & Download
- **Web (`ChatWindow.tsx`)**:
  - `EncryptedMediaCard` fetches and verifies SHA-256 integrity, decrypts AES-256-GCM payloads into an in-memory Object URL cached by `url:sha256`, and renders inline image previews (with open/download buttons), `<video>`/`<audio>` players, or document cards with file size and save button.
  - `PlainAttachmentCard` renders unencrypted attachments as clickable/downloadable inline images (`<img>`), media players, or structured document cards (extension badge, formatted size, Download link), suppressing duplicate raw filename text when the card already displays `fileName`. Any legacy `.enc` attachment lacking an available key envelope displays an `Encrypted key unavailable` card cleanly.
  - `apps/web/vite.config.ts` proxies `/uploads` alongside `/api`, `/socket.io`, and `/metrics` to the local backend (`http://localhost:4000`).
- **Mobile (`apps/mobile/app/chat/[id].tsx`)**: Resolves relative `/uploads/...` paths against the API origin (supporting `10.0.2.2` on Android emulators) and renders inline `Image` previews or interactive document cards (`Linking.openURL`) without duplicating filename text.

## Storage Drivers (`StorageService`)
- `STORAGE_DRIVER=local`: Saves `.enc` files in `STORAGE_LOCAL_DIR` (`./uploads`), served over `/uploads`.
- `STORAGE_DRIVER=s3 | minio | r2`: Uses `@aws-sdk/client-s3` (`PutObjectCommand`, `GetObjectCommand`, `DeleteObjectCommand`) and `@aws-sdk/s3-request-presigner` (1-hour signed download URLs, 15-minute signed upload URLs), tracked via `MediaObject` in PostgreSQL.
