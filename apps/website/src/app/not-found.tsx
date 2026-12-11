import React from 'react';
import { Button } from '@/components/ui';
import { PageContainer } from '@/components/layout/PageContainer';

export default function NotFound() {
  return (
    <PageContainer className="py-24 text-center space-y-5 max-w-lg">
      <div className="text-5xl font-bold font-mono text-primary">404</div>
      <h1 className="text-2xl font-bold text-foreground">Page Not Found</h1>
      <p className="text-sm text-muted-foreground">
        The page you are looking for does not exist or has been moved.
      </p>
      <div className="pt-2 flex justify-center gap-3">
        <Button href="/" variant="primary">
          Back to Home
        </Button>
        <Button href="/download" variant="outline">
          Download Android APK
        </Button>
      </div>
    </PageContainer>
  );
}
