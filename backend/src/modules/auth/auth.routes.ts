import { Router } from 'express';
import { authController } from './auth.controller.js';
import { validateRequest } from '../../middleware/validation.middleware.js';
import {
  phoneAuthSchema,
  verifyOtpSchema,
  refreshTokenSchema,
  loginPasswordSchema,
  signupWithPasswordSchema,
  resetPasswordSchema,
  firebaseVerifySchema,
} from '@messenger/shared';
import { otpLimiter } from '../../middleware/rate-limiter.middleware.js';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { seedDemoAccounts } from '../../services/seed.service.js';

const router = Router();

// Seed demo accounts in database (local or hosted)
router.all('/seed-demo-accounts', async (_req, res) => {
  try {
    const result = await seedDemoAccounts(true);
    res.status(200).json({ success: true, message: 'Demo accounts seeded successfully', data: result });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Password-based authentication
router.post('/login', validateRequest(loginPasswordSchema), (req, res, next) => {
  authController.loginWithPassword(req, res, next);
});

router.post('/register', validateRequest(signupWithPasswordSchema), (req, res, next) => {
  authController.registerWithPassword(req, res, next);
});

router.post('/reset-password', validateRequest(resetPasswordSchema), (req, res, next) => {
  authController.resetPassword(req, res, next);
});

// OTP verification and dispatch
router.get('/send-otp', (_req, res) => {
  res.status(200).json({
    success: true,
    message: 'OTP verification endpoint is active. Send a POST request with { "phoneNumber": "+[country][number]" } to receive an OTP.',
  });
});

router.post('/send-otp', otpLimiter, validateRequest(phoneAuthSchema), (req, res, next) => {
  authController.sendOtp(req, res, next);
});

router.post('/verify-otp', validateRequest(verifyOtpSchema), (req, res, next) => {
  authController.verifyOtp(req, res, next);
});

router.post('/firebase-verify', validateRequest(firebaseVerifySchema), (req, res, next) => {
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

