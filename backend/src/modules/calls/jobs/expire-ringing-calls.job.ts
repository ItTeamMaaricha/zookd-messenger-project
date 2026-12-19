import { callsService } from '../calls.service.js';

export function startExpireRingingCallsJob(intervalMs = 15_000): NodeJS.Timeout {
  const timer = setInterval(() => {
    void callsService.expireStaleRingingCalls().catch(() => {});
  }, intervalMs);
  timer.unref?.();
  return timer;
}
