'use client';

import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Alert, Button, Card, Input, Label, Textarea } from '@/components/ui';

const contactSchema = z.object({
  name: z.string().min(2, 'Please enter your full name'),
  email: z.string().email('Please enter a valid work or personal email'),
  phone: z.string().min(7, 'Please enter a valid phone number with country code'),
  interest: z.enum(['SUBSCRIPTION', 'ENTERPRISE', 'DEMO', 'SUPPORT']),
  message: z.string().min(10, 'Please share a brief note (at least 10 characters)'),
});

type ContactFormValues = z.infer<typeof contactSchema>;

export function ContactForm() {
  const [submitted, setSubmitted] = useState<ContactFormValues | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ContactFormValues>({
    resolver: zodResolver(contactSchema as any),
    defaultValues: { interest: 'SUBSCRIPTION' },
  });

  const onSubmit = async (values: ContactFormValues) => {
    await new Promise((r) => setTimeout(r, 350));
    setSubmitted(values);
    reset();
  };

  return (
    <Card variant="default" className="space-y-5">
      {submitted && (
        <Alert variant="success" title="Inquiry Received">
          Thank you, {submitted.name}. Our team will contact you at {submitted.phone} / {submitted.email} regarding your{' '}
          {submitted.interest.toLowerCase()} request.
        </Alert>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <Label htmlFor="name" required>
              Full Name
            </Label>
            <Input id="name" placeholder="Shashank Kumar" errorMessage={errors.name?.message} {...register('name')} />
          </div>
          <div>
            <Label htmlFor="email" required>
              Email Address
            </Label>
            <Input
              id="email"
              type="email"
              placeholder="you@company.com"
              errorMessage={errors.email?.message}
              {...register('email')}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <Label htmlFor="phone" required>
              Phone Number (E.164)
            </Label>
            <Input
              id="phone"
              placeholder="+91 9876543210"
              errorMessage={errors.phone?.message}
              {...register('phone')}
            />
          </div>
          <div>
            <Label htmlFor="interest" required>
              Inquiry Type
            </Label>
            <select
              id="interest"
              {...register('interest')}
              className="w-full rounded-md border border-border bg-background px-3.5 py-2.5 text-sm text-foreground focus:border-primary focus:outline-none"
            >
              <option value="SUBSCRIPTION">Subscription Activation</option>
              <option value="ENTERPRISE">Private / Enterprise Deployment</option>
              <option value="DEMO">Product Walkthrough & Demo</option>
              <option value="SUPPORT">Technical Support</option>
            </select>
          </div>
        </div>

        <div>
          <Label htmlFor="message" required>
            Project or Team Details
          </Label>
          <Textarea
            id="message"
            placeholder="Tell us about your team size, Android/Web requirements, or subscription questions..."
            errorMessage={errors.message?.message}
            {...register('message')}
          />
        </div>

        <Button type="submit" variant="primary" size="lg" loading={isSubmitting} fullWidth>
          Send Inquiry
        </Button>
      </form>
    </Card>
  );
}
