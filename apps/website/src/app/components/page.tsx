import React from 'react';
import { generatePageMetadata } from '@/lib/seo/metadata';
import { PageContainer, SectionWrapper } from '@/components/layout/PageContainer';
import {
  Accordion,
  Alert,
  Avatar,
  Badge,
  Breadcrumb,
  Button,
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
  CodeBlock,
  Input,
  Label,
  Progress,
  Separator,
  Skeleton,
  Spinner,
  Table,
  Tabs,
} from '@/components/ui';
import { PageHeader } from '@/components/sections';

export const metadata = generatePageMetadata({
  title: 'UI Design System & Components',
  description: 'Internal design system showcase of Zookd Messenger reusable UI primitives and variants.',
  path: '/components',
  noIndex: true,
});

export default function ComponentsShowcasePage() {
  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: 'Home', href: '/' }, { label: 'Components' }]}
        badge="Design System Reference"
        title="Reusable UI Component Library"
        description="All components consume centralized CSS custom properties from src/styles/theme.css and src/config/theme.ts."
      />

      <SectionWrapper>
        <PageContainer className="space-y-10">
          <Card variant="default" className="space-y-4">
            <CardTitle>Buttons (Variants & Sizes)</CardTitle>
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="primary">Primary</Button>
              <Button variant="secondary">Secondary</Button>
              <Button variant="outline">Outline</Button>
              <Button variant="ghost">Ghost</Button>
              <Button variant="destructive">Destructive</Button>
              <Button variant="link">Link</Button>
              <Button variant="primary" loading>Loading</Button>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button size="xs">Extra Small</Button>
              <Button size="sm">Small</Button>
              <Button size="md">Medium</Button>
              <Button size="lg">Large</Button>
            </div>
          </Card>

          <Card variant="default" className="space-y-4">
            <CardTitle>Badges & Avatars</CardTitle>
            <div className="flex flex-wrap items-center gap-2.5">
              <Badge variant="default">Default</Badge>
              <Badge variant="primary" dot>Primary</Badge>
              <Badge variant="success" dot>Active</Badge>
              <Badge variant="warning">Requested</Badge>
              <Badge variant="destructive">Disabled</Badge>
              <Badge variant="soft">E2EE</Badge>
              <Badge variant="outline">Outline</Badge>
            </div>
            <div className="flex items-center gap-3 pt-2">
              <Avatar initials="SJ" size="sm" />
              <Avatar initials="ZK" size="md" />
              <Avatar initials="AD" size="lg" />
            </div>
          </Card>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Card variant="default" className="space-y-4">
              <CardTitle>Inputs & Alerts</CardTitle>
              <div>
                <Label htmlFor="demo-input" required>Default Input</Label>
                <Input id="demo-input" placeholder="+91 9876543210" />
              </div>
              <div>
                <Label htmlFor="demo-err">Error State</Label>
                <Input id="demo-err" defaultValue="invalid" errorMessage="Invalid phone format" />
              </div>
              <Alert variant="info" title="Design Token Powered">
                Changing --primary in src/styles/theme.css updates every component globally.
              </Alert>
            </Card>

            <Card variant="default" className="space-y-4">
              <CardTitle>Progress, Spinners, Tabs & Code</CardTitle>
              <Progress value={68} />
              <div className="flex items-center gap-4">
                <Spinner size="sm" />
                <Spinner size="md" />
                <Skeleton className="h-6 w-40" />
              </div>
              <Tabs
                items={[
                  { id: 'a', label: 'Overview', content: <p className="text-xs text-muted-foreground">Server-rendered tab content.</p> },
                  { id: 'b', label: 'Checksum', content: <CodeBlock label="SHA-256" code="e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855" /> },
                ]}
              />
            </Card>
          </div>

          <Card variant="default" className="space-y-4">
            <CardTitle>Breadcrumb, Accordion & Table</CardTitle>
            <Breadcrumb items={[{ label: 'Home', href: '/' }, { label: 'Features', href: '/features' }, { label: 'E2EE' }]} />
            <Separator />
            <Accordion
              items={[
                { id: '1', title: 'Accessible Keyboard Accordion', content: 'Follows centralized theme tokens and Tailwind CSS transitions.' },
                { id: '2', title: 'Reusable Across Pages', content: 'Used on Home FAQ and feature documentation.' },
              ]}
            />
            <Table>
              <thead className="border-b border-border bg-muted/40 text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5">Component</th>
                  <th className="px-4 py-2.5">Rendering</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border text-xs">
                <tr>
                  <td className="px-4 py-2.5 font-medium">Button / Card / Badge</td>
                  <td className="px-4 py-2.5 text-muted-foreground">Zero-JS Server Component</td>
                </tr>
                <tr>
                  <td className="px-4 py-2.5 font-medium">Accordion / Tabs / Form</td>
                  <td className="px-4 py-2.5 text-muted-foreground">Isolated Client Island</td>
                </tr>
              </tbody>
            </Table>
          </Card>
        </PageContainer>
      </SectionWrapper>
    </>
  );
}
