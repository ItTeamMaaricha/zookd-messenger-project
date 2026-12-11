import React from 'react';
import { CheckCheck, Lock, Mic, Search, ShieldCheck, Smile, Star } from 'lucide-react';
import { Badge, Card } from '@/components/ui';
import { PageContainer, SectionWrapper } from '@/components/layout/PageContainer';

const MICRO_WAVE = [40, 80, 60, 100, 50, 85, 70, 95, 45, 75];

const EVERYDAY_TOOLS = [
  {
    icon: Smile,
    title: 'Emoji Reactions & Replies',
    description: 'React to any message, quote-reply in threads, or forward to trusted friends and groups.',
  },
  {
    icon: Star,
    title: 'Pinned & Starred Messages',
    description: 'Pin important announcements in chats and star key details for quick lookup later.',
  },
  {
    icon: Search,
    title: 'In-Chat & Document Search',
    description: 'Search across conversation history or find keywords directly inside shared text, CSV, and code files.',
  },
  {
    icon: ShieldCheck,
    title: '15m Edit & 24h Delete',
    description: 'Fix typos within 15 minutes or delete messages for yourself or everyone within 24 hours.',
  },
];

export function AnimatedFeatureHighlights() {
  return (
    <SectionWrapper>
      <PageContainer className="space-y-10">
        <div className="max-w-2xl space-y-2">
          <Badge variant="primary" dot>
            Live Messaging Experience
          </Badge>
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
            Every Detail Crafted for Speed, Clarity &amp; Control
          </h2>
          <p className="text-sm sm:text-base text-muted-foreground">
            Real-time typing presence, animated voice waveforms, verified encryption badges, and everyday chat tools
            built seamlessly into Android, iOS, and Web.
          </p>
        </div>

        {/* Animated Live UI Micro-Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {/* Card 1: Animated Typing & Receipts */}
          <Card variant="default" className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-foreground">Live Presence &amp; Ticks</span>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-success">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-success opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-success" />
                </span>
                Online
              </span>
            </div>
            <div className="rounded-lg border border-border bg-background p-3.5 space-y-2.5">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1.5 text-xs text-muted-foreground">
                <span>Alice is typing</span>
                <span className="flex gap-0.5 items-center">
                  <span className="h-1.5 w-1.5 rounded-full bg-primary animate-bounce" />
                  <span className="h-1.5 w-1.5 rounded-full bg-primary animate-bounce [animation-delay:150ms]" />
                  <span className="h-1.5 w-1.5 rounded-full bg-primary animate-bounce [animation-delay:300ms]" />
                </span>
              </div>
              <div className="flex items-center justify-between text-[11px] text-muted-foreground pt-1">
                <span>Sent • Delivered • Read</span>
                <CheckCheck className="h-4 w-4 text-accent" />
              </div>
            </div>
          </Card>

          {/* Card 2: Animated Voice Waveform */}
          <Card variant="default" className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-foreground">Interactive Voice Notes</span>
              <Badge variant="soft">1x / 1.5x / 2x</Badge>
            </div>
            <div className="rounded-lg border border-border bg-primary/10 p-3.5 flex items-center gap-3">
              <div className="h-8 w-8 rounded-full bg-primary text-primary-foreground flex items-center justify-center shrink-0">
                <Mic className="h-4 w-4" />
              </div>
              <div className="flex items-center gap-[3px] h-7 flex-1">
                {MICRO_WAVE.map((h, i) => (
                  <span
                    key={i}
                    className="w-1 rounded-full bg-primary animate-wave-bar origin-bottom"
                    style={{ height: `${h}%`, animationDelay: `${i * 110}ms` }}
                  />
                ))}
              </div>
              <span className="font-mono text-[11px] font-semibold text-primary">0:24</span>
            </div>
          </Card>

          {/* Card 3: Animated E2EE Verification */}
          <Card variant="default" className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-foreground">Zero-Knowledge Lock</span>
              <Badge variant="success">X3DH Active</Badge>
            </div>
            <div className="rounded-lg border border-border bg-background p-3.5 flex items-center gap-3">
              <div className="relative flex h-10 w-10 items-center justify-center rounded-lg bg-primary/15 text-primary shrink-0">
                <Lock className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-foreground">60-Digit Safety Number</div>
                <div className="font-mono text-[11px] text-muted-foreground truncate">
                  48291 03948 77210 55921 ...
                </div>
              </div>
            </div>
          </Card>
        </div>

        {/* Everyday Superpowers Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {EVERYDAY_TOOLS.map((tool) => {
            const Icon = tool.icon;
            return (
              <Card key={tool.title} variant="flat" className="space-y-2">
                <Icon className="h-5 w-5 text-primary" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-foreground">{tool.title}</h3>
                <p className="text-xs text-muted-foreground leading-relaxed">{tool.description}</p>
              </Card>
            );
          })}
        </div>
      </PageContainer>
    </SectionWrapper>
  );
}
