import { NextResponse } from 'next/server';
import { Resend } from 'resend';
import { z } from 'zod';
import { profile } from '@/data/profile';

const contactSchema = z.object({
  name: z.string().trim().min(2, 'Please enter your name (at least 2 characters).').max(120),
  email: z.string().trim().email('Please enter a valid email address.').max(160),
  message: z
    .string()
    .trim()
    .min(10, 'Please enter a short message (at least 10 characters).')
    .max(4000),
  website: z.string().optional(), // honeypot
});

export async function POST(request: Request) {
  try {
    const body: unknown = await request.json();
    const parsed = contactSchema.safeParse(body);

    if (!parsed.success) {
      const firstError = parsed.error.issues[0]?.message ?? 'Invalid form submission.';
      return NextResponse.json({ ok: false, error: firstError }, { status: 400 });
    }

    const { name, email, message, website } = parsed.data;

    // Silently succeed if bot filled the hidden honeypot
    if (website && website.trim().length > 0) {
      return NextResponse.json({ ok: true, message: 'Message received.' });
    }

    const resendKey = process.env.RESEND_API_KEY?.trim();
    const web3FormsKey = process.env.WEB3FORMS_ACCESS_KEY?.trim();
    const toEmail = process.env.CONTACT_TO_EMAIL?.trim() || profile.email;
    const fromEmail =
      process.env.CONTACT_FROM_EMAIL?.trim() || 'Portfolio Contact <onboarding@resend.dev>';

    // Provider 1: Resend (Recommended for production on Vercel)
    if (resendKey) {
      const resend = new Resend(resendKey);
      const { error } = await resend.emails.send({
        from: fromEmail,
        to: [toEmail],
        replyTo: email,
        subject: `[Portfolio] Message from ${name}`,
        text: `Name: ${name}\nEmail: ${email}\n\n${message}`,
      });

      if (error) {
        return NextResponse.json(
          { ok: false, error: 'Email service returned an error. Please email me directly.' },
          { status: 502 }
        );
      }

      return NextResponse.json({
        ok: true,
        message: 'Message sent! Thanks for reaching out — I will reply within 24 hours.',
      });
    }

    // Provider 2: Web3Forms fallback (optional zero-backend key)
    if (web3FormsKey) {
      const response = await fetch('https://api.web3forms.com/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          access_key: web3FormsKey,
          subject: `[Portfolio] Message from ${name}`,
          name,
          email,
          message,
        }),
      });

      if (!response.ok) {
        return NextResponse.json(
          { ok: false, error: 'Could not forward message. Please email me directly.' },
          { status: 502 }
        );
      }

      return NextResponse.json({
        ok: true,
        message: 'Message sent! Thanks for reaching out — I will reply within 24 hours.',
      });
    }

    // Fail safely in production when no email provider is configured so leads are never silently dropped
    if (process.env.NODE_ENV === 'production') {
      console.error(
        '[Portfolio Contact] Missing RESEND_API_KEY and WEB3FORMS_ACCESS_KEY in production.'
      );
      return NextResponse.json(
        {
          ok: false,
          code: 'MAIL_NOT_CONFIGURED',
          error: `Contact form delivery is temporarily unavailable. Please copy my email (${profile.email}) and reach out directly.`,
        },
        { status: 503 }
      );
    }

    // Local development preview mode — allows verifying form UX before adding an API key
    console.info('[Portfolio Contact Dev Preview]', { name, email, message });
    return NextResponse.json({
      ok: true,
      mode: 'demo',
      message:
        'Local dev mode: form validated cleanly! Add RESEND_API_KEY or WEB3FORMS_ACCESS_KEY in .env.local to deliver live emails.',
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: 'Invalid request payload.' },
      { status: 400 }
    );
  }
}
