import { Router } from 'express';
import { authController } from './auth.controller.js';
import { validateRequest } from '../../middleware/validation.middleware.js';
import { phoneAuthSchema, verifyOtpSchema, refreshTokenSchema } from '@messenger/shared';
import { otpLimiter } from '../../middleware/rate-limiter.middleware.js';
import { requireAuth } from '../../middleware/auth.middleware.js';

const router = Router();

router.post('/send-otp', otpLimiter, validateRequest(phoneAuthSchema), (req, res, next) => {
  authController.sendOtp(req, res, next);
});

router.post('/verify-otp', validateRequest(verifyOtpSchema), (req, res, next) => {
  authController.verifyOtp(req, res, next);
});

router.post('/firebase-verify', (req, res, next) => {
  authController.verifyFirebaseToken(req, res, next);
});

router.post('/refresh', validateRequest(refreshTokenSchema), (req, res, next) => {
  authController.refresh(req, res, next);
});

router.post('/logout', requireAuth, (req, res, next) => {
  authController.logout(req, res, next);
});

router.post('/logout-all', requireAuth, (req, res, next) => {
  authController.logoutAll(req, res, next);
});

export const authRoutes = router;

