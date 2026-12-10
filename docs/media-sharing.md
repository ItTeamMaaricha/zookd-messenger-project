# Encrypted Media & Document Sharing

## Supported File Types
- Images (`image/*`), Videos (`video/*` including `.mp4`, `.mov`, `.webm`, `.mkv`, `.avi`, `.m4v`, `.3gp`), Audio (`audio/*` including `.mp3`, `.wav`, `.m4a`, `.ogg`, `.aac`, `.flac`, `.opus`), Documents (`.pdf`, `.doc`, `.docx`, `.xls`, `.xlsx`, `.ppt`, `.pptx`, `.txt`, `.csv`, `.zip`), up to **50 MB** per upload (`media.routes.ts`).

## Client-Side Encryption & Adaptive Fallback Workflow
1. Client selects one or more files via the Paperclip picker (or **Drag-and-Drop** on Web; or **Audio / Video / Photo / Document** sheet on Mobile) and resolves the MIME type (with extension inference via `inferMimeType()`).
2. `webE2ee.hasRemotePeerDevices()` checks whether at least one remote participant device has active E2EE prekey bundles:
   - **Encrypted path (`canEncrypt === true`)**: `webE2ee.encryptAndUploadMedia()` encrypts bytes client-side with **AES-256-GCM** (random 32-byte `mediaKey` + 12-byte `iv`), computes `ciphertextSha256B64`, uploads the `.enc` blob via `POST /api/v1/media/upload` (or S3/MinIO/R2 presigned URL), and embeds the decryption pointer in the E2EE envelope.
   - **Plain fallback path (`canEncrypt === false`)**: When a recipient has not registered an active E2EE device yet (e.g., all remote devices are revoked/unregistered), `webE2ee.uploadPlainMedia()` uploads the unencrypted file (`mediaEncrypted: false`) so both sender and recipient can still preview and download it directly.

## Client-Side Rendering, Decryption & WhatsApp/Telegram Modal Dialog Viewer
- **Web ([ChatWindow.tsx](file:///home/moon/Documents/Dev-Projects/zookd/messenger/apps/web/src/components/chat/ChatWindow.tsx) & [MediaViewerModal.tsx](file:///home/moon/Documents/Dev-Projects/zookd/messenger/apps/web/src/components/chat/MediaViewerModal.tsx))**:
  - `EncryptedMediaCard` fetches and verifies SHA-256 integrity, decrypts AES-256-GCM payloads into an in-memory Object URL cached by `url:sha256`, and renders inline image previews (with open/download buttons), `<video>`/`<audio>` players, or document cards with file size and save button.
  - `PlainAttachmentCard` renders unencrypted attachments as clickable/downloadable inline images (`<img>`), media players, or structured document cards (extension badge, formatted size, Download link), suppressing duplicate raw filename text when the card already displays `fileName`. Any legacy `.enc` attachment lacking an available key envelope displays an `Encrypted key unavailable` card cleanly.
  - Clicking/tapping any image, video, audio file/voice note, or document (or Shared Media/Docs items inside `ContactProfileModal.tsx`) opens the **WhatsApp/Telegram-style Modal Dialog Media Viewer** featuring:
    - Blurred-backdrop dialog chrome with sender avatar, name, timestamp, E2EE lock badge, caption footer, and a horizontal **gallery thumbnail strip**.
    - **Images**: 2-finger pinch-to-zoom (`1x–5x`), mouse-wheel zoom, double-tap/double-click zoom (`1x ↔ 2.5x`), clamped 1-finger touch & mouse drag-to-pan, and `90°` rotation.
    - **Videos**: custom video dialog player with center Play/Pause overlay, buffering indicator, draggable range scrubber, `-10s`/`+10s` skip, mute, `1x / 1.5x / 2x` speed, and fullscreen.
    - **Audio & Voice Notes**: custom player dialog card with an interactive **32-bar waveform scrubber**, `-10s`/`+10s` skip controls, and `1x / 1.5x / 2x` playback speed.
    - **Files & Documents**: embedded **PDF** reader (`<iframe>`), interactive **CSV/TSV spreadsheet table grid** (with Raw toggle), pretty-printed **JSON** & **line-numbered text/code/Markdown** reader (with **Find in file** search bar, Wrap & Copy), and color-coded **DOCX / XLSX / PPTX / ZIP** download cards.
  - `apps/web/vite.config.ts` proxies `/uploads` alongside `/api`, `/socket.io`, and `/metrics` to the local backend (`http://localhost:4000`).
- **Mobile ([chat/[id].tsx](file:///home/moon/Documents/Dev-Projects/zookd/messenger/apps/mobile/app/chat/[id].tsx) & [MediaViewerModal.tsx](file:///home/moon/Documents/Dev-Projects/zookd/messenger/apps/mobile/components/MediaViewerModal.tsx))**: Resolves relative `/uploads/...` paths against the API origin (supporting `10.0.2.2` on Android emulators) and opens a matching custom WhatsApp/Telegram modal dialog on tap across images (**`PanResponder` 2-finger pinch-to-zoom `1x–5x`, 1-finger drag-to-pan, double-tap `1x ↔ 2.5x`, Web wheel zoom, live `%` reset pill & `90°` rotate**), custom touch-scrubbable video player (with `-10s`/`+10s` skip & fullscreen), interactive 28-bar waveform audio modal, CSV table & line-numbered text/JSON viewer (with **Find in document** search bar), pure-JS PDF inspector + native Share/Open (`expo-av` + `Linking`/`Share`), and color-coded Office/Archive cards with bottom thumbnail gallery strip.
- **Admin Console ([apps/admin/src/app/media/page.tsx](file:///home/moon/Documents/Dev-Projects/zookd/messenger/apps/admin/src/app/media/page.tsx))**: Provides an `Eye` preview modal for unencrypted media objects while enforcing zero-knowledge encryption notices for `.enc` E2EE objects.

## Storage Drivers (`StorageService`)
- `STORAGE_DRIVER=local`: Saves `.enc` files in `STORAGE_LOCAL_DIR` (`./uploads`), served over `/uploads`.
- `STORAGE_DRIVER=s3 | minio | r2`: Uses `@aws-sdk/client-s3` (`PutObjectCommand`, `GetObjectCommand`, `DeleteObjectCommand`) and `@aws-sdk/s3-request-presigner` (1-hour signed download URLs, 15-minute signed upload URLs), tracked via `MediaObject` in PostgreSQL.
