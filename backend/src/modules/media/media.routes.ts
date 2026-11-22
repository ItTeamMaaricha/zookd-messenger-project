import multer from 'multer';
import { Router, Request, Response } from 'express';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { storageService } from '../../services/storage.service.js';

const upload = multer({
  limits: {
    fileSize: 25 * 1024 * 1024, // 25 MB max limit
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

    const result = await storageService.saveFile(
      req.file.originalname,
      req.file.buffer,
      req.file.mimetype
    );

    res.status(201).json({ success: true, data: result });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

export const mediaRoutes = router;

