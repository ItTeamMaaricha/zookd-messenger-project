'use client';

import React, { useState } from 'react';
import { CheckCheck, FileText, Lock, Mic, PhoneCall, ZoomIn } from 'lucide-react';
import { Badge, Button, Card } from '@/components/ui';
import { PageContainer, SectionWrapper } from '@/components/layout/PageContainer';
import { cn } from '@/lib/utils/cn';

const TABS = [
  { id: 'chat', label: 'Encrypted Chat & Waveforms' },
  { id: 'call', label: '1-on-1 & Group Voice Calls' },
  { id: 'media', label: 'Pinch-to-Zoom Media & Docs' },
] as const;

const WAVE_HEIGHTS = [35, 65, 90, 50, 80, 100, 60, 45, 85, 70, 55, 95, 75, 40, 65, 50];

export function InteractivePreviewSection() {
  const [activeTab, setActiveTab] = useState<'chat' | 'call' | 'media'>('chat');
  const [previewZoomed, setPreviewZoomed] = useState(false);

  return (
    <SectionWrapper className="bg-card border-y border-border">
      <PageContainer className="space-y-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <Badge variant="primary" dot>
              Interactive Product Preview
            </Badge>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
              See How Zookd Feels in Action
            </h2>
            <p className="text-sm sm:text-base text-muted-foreground">
              Switch between encrypted messaging, live audio calling, and real-time subscription unlocking.
            </p>
          </div>

          <div className="inline-flex flex-wrap gap-1 rounded-lg border border-border bg-background p-1">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={cn(
                  'rounded-md px-3 py-1.5 text-xs font-semibold transition-colors',
                  activeTab === t.id
                    ? 'bg-primary text-primary-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <Card variant="elevated" padding="lg" className="bg-background">
          {activeTab === 'chat' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-5 space-y-3">
                <h3 className="text-xl font-bold text-foreground">Zero-Knowledge Messaging + Voice Waveforms</h3>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  Messages encrypt client-side with X3DH + Double Ratchet before leaving your device. Voice notes and
                  audio files render with interactive scrubbable waveforms and 1x / 1.5x / 2x playback.
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <Badge variant="success">3-State Read Receipts</Badge>
                  <Badge variant="outline">15m Text-Only Edits</Badge>
                  <Badge variant="outline">Pinch-to-Zoom Media</Badge>
                </div>
              </div>

              <div className="lg:col-span-7">
                <div className="rounded-xl border border-border bg-card p-4 sm:p-5 space-y-3.5 animate-fade-up">
                  <div className="flex items-center justify-between border-b border-border pb-3">
                    <div className="flex items-center gap-2.5">
                      <div className="h-9 w-9 rounded-full bg-primary/15 border border-primary/30 flex items-center justify-center text-xs font-bold text-primary">
                        AJ
                      </div>
                      <div>
                        <div className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                          Alice Johnson <Lock className="h-3.5 w-3.5 text-primary" />
                        </div>
                        <div className="text-[11px] text-success">online • E2EE verified</div>
                      </div>
                    </div>
                    <Badge variant="primary">60-Digit Verified</Badge>
                  </div>

                  <div className="space-y-2.5">
                    <div className="max-w-[82%] rounded-lg rounded-tl-none border border-border bg-background px-3.5 py-2.5 text-xs text-foreground shadow-sm">
                      Sent the signed PDF contract and voice brief. Everything is AES-256-GCM encrypted.
                      <div className="text-[10px] text-muted-foreground mt-1">10:41 AM</div>
                    </div>

                    <div className="ml-auto max-w-[82%] rounded-lg rounded-tr-none bg-primary text-primary-foreground px-3.5 py-2.5 text-xs shadow-sm">
                      <div className="flex items-center gap-2.5">
                        <div className="h-7 w-7 rounded-full bg-white/20 flex items-center justify-center shrink-0">
                          <Mic className="h-3.5 w-3.5" />
                        </div>
                        <div className="flex items-center gap-[3px] h-7 flex-1">
                          {WAVE_HEIGHTS.map((h, idx) => (
                            <span
                              key={idx}
                              className="w-1 rounded-full bg-white/90 animate-wave-bar origin-bottom"
                              style={{
                                height: `${h}%`,
                                animationDelay: `${(idx % 6) * 140}ms`,
                              }}
                            />
                          ))}
                        </div>
                        <span className="font-mono text-[10px] opacity-90">0:18 • 1.5x</span>
                      </div>
                      <div className="flex items-center justify-end gap-1 text-[10px] opacity-90 mt-1">
                        <span>10:42 AM</span>
                        <CheckCheck className="h-3.5 w-3.5" />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'call' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-5 space-y-3">
                <h3 className="text-xl font-bold text-foreground">1-on-1 WebRTC + LiveKit SFU Escalation</h3>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  Initiate calls seamlessly across Web and Mobile. Add participants mid-call to escalate from P2P WebRTC
                  into an encrypted LiveKit SFU group audio room.
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <Badge variant="success">Web ↔ Mobile</Badge>
                  <Badge variant="outline">STUN / Coturn TURN</Badge>
                  <Badge variant="outline">Opus HD Audio</Badge>
                </div>
              </div>

              <div className="lg:col-span-7 flex justify-center">
                <div className="w-full max-w-md rounded-xl border border-border bg-card p-6 text-center space-y-5 animate-fade-up">
                  <div className="relative mx-auto w-20 h-20 flex items-center justify-center">
                    <span className="absolute inset-0 rounded-full bg-primary/20 animate-ping" />
                    <span className="relative flex h-16 w-16 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-md">
                      <PhoneCall className="h-7 w-7" />
                    </span>
                  </div>
                  <div>
                    <div className="text-base font-bold text-foreground">Project Architects — SFU Audio</div>
                    <div className="text-xs text-primary font-mono mt-0.5">Connected • 04:19 • Frame E2EE Active</div>
                  </div>
                  <div className="flex justify-center gap-2">
                    <Badge variant="soft">Alice (Speaking)</Badge>
                    <Badge variant="default">Shashank</Badge>
                    <Badge variant="default">Bob</Badge>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'media' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-5 space-y-3">
                <h3 className="text-xl font-bold text-foreground">Pinch-to-Zoom Photos, HD Video &amp; Docs</h3>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  Share up to 50 MB files encrypted on your device. Pinch or double-tap to zoom photos up to 5x, scrub
                  HD videos with speed controls, or search inside PDFs, CSV tables, and code files.
                </p>
                <Button variant="primary" size="sm" onClick={() => setPreviewZoomed((z) => !z)}>
                  <ZoomIn className="h-3.5 w-3.5" />
                  {previewZoomed ? 'Reset Preview (100%)' : 'Test Zoom Preview (200%)'}
                </Button>
              </div>

              <div className="lg:col-span-7">
                <div className="rounded-xl border border-border bg-card p-5 space-y-4 animate-fade-up">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                      <FileText className="h-4 w-4 text-primary" />
                      Unified Modal Viewer
                    </div>
                    <Badge variant="primary">{previewZoomed ? '200% Zoomed' : '100% Fit'}</Badge>
                  </div>
                  <div className="overflow-hidden rounded-lg border border-border bg-background p-4">
                    <div
                      className={cn(
                        'rounded-md border border-border bg-primary/10 p-4 text-center transition-transform duration-300',
                        previewZoomed && 'scale-110'
                      )}
                    >
                      <div className="text-xs font-semibold text-primary">Encrypted Photo / CSV / PDF Preview</div>
                      <div className="text-[11px] text-muted-foreground mt-1">
                        Pinch, pan, rotate 90°, scrub video, or search text inside documents
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </Card>
      </PageContainer>
    </SectionWrapper>
  );
}
