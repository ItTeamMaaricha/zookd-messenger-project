import multer from 'multer';
import { Router, Request, Response } from 'express';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { storageService } from '../../services/storage.service.js';
import { prisma } from '../../database/prisma.js';

const upload = multer({
  limits: {
    fileSize: 50 * 1024 * 1024, // 50 MB limit for encrypted media/documents
  },
});

const router = Router();
router.use(requireAuth);

router.post('/upload', upload.single('file'), async (req: Request, res: Response): Promise<void> => {
  try {
    if (!req.file) {
      res.status(400).json({ success: false, message: 'No file provided' });
      return;
    }

    const isEncrypted = req.body?.isEncrypted === 'true' || req.body?.isEncrypted === true;
    const ciphertextSha256 = typeof req.body?.ciphertextSha256 === 'string' ? req.body.ciphertextSha256 : null;
    const rawConversationId = typeof req.body?.conversationId === 'string' ? req.body.conversationId.trim() : '';
    const conversationId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rawConversationId)
      ? rawConversationId
      : null;
    const originalName = typeof req.body?.originalName === 'string' ? req.body.originalName : req.file.originalname;
    const mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType : req.file.mimetype;

    const result = await storageService.saveFile(originalName, req.file.buffer, mimeType, {
      uploaderId: req.user!.id,
      conversationId,
      isEncrypted,
      ciphertextSha256,
    });

    res.status(201).json({ success: true, data: result });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.post('/presign-upload', async (req: Request, res: Response): Promise<void> => {
  try {
    const { fileName, mimeType, isEncrypted } = req.body;
    if (!fileName || !mimeType) {
      res.status(400).json({ success: false, message: 'fileName and mimeType are required' });
      return;
    }
    const presigned = await storageService.createPresignedUploadUrl(
      fileName,
      mimeType,
      isEncrypted !== false
    );
    if (!presigned) {
      res.status(200).json({
        success: true,
        data: { mode: 'direct', uploadEndpoint: '/api/v1/media/upload' },
      });
      return;
    }
    res.status(200).json({ success: true, data: { mode: 'presigned', ...presigned } });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.get('/:id/download-url', async (req: Request, res: Response): Promise<void> => {
  try {
    const media = await prisma.mediaObject.findUnique({ where: { id: req.params.id as string } });
    if (!media) {
      res.status(404).json({ success: false, message: 'Media object not found' });
      return;
    }
    const url = await storageService.getDownloadUrl(media.storageKey);
    res.status(200).json({ success: true, data: { url, isEncrypted: media.isEncrypted } });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

export const mediaRoutes = router;
