import { z } from "zod";

/** Current version of the privacy notice customers consent to. Bump when the notice changes. */
export const PRIVACY_NOTICE_VERSION = "2026-12-16";

// Mirrors the `customers.facebook_profile_url` check constraint.
const facebookUrlPattern = /^https:\/\/(www\.|m\.)?facebook\.com\/[A-Za-z0-9.\-_/?=&]+$/;

export const courseRequestSchema = z.object({
  email: z.string().trim().email().max(254),
  courseId: z.string().uuid(),
  facebookProfileUrl: z
    .string()
    .trim()
    .regex(facebookUrlPattern, "Must be a facebook.com profile URL")
    .max(500)
    .optional()
    .or(z.literal("")),
  message: z.string().trim().max(2000).optional().or(z.literal("")),
  consent: z.literal(true, { message: "You must accept the privacy notice" }),
  turnstileToken: z.string().min(1, "Captcha verification is required"),
});
export type CourseRequestInput = z.infer<typeof courseRequestSchema>;

export const contactSchema = z.object({
  name: z.string().trim().min(1).max(200),
  email: z.string().trim().email().max(254),
  message: z.string().trim().min(1).max(2000),
  turnstileToken: z.string().min(1, "Captcha verification is required"),
});
export type ContactInput = z.infer<typeof contactSchema>;

export const instructorSubmissionSchema = z.object({
  instructorEmail: z.string().trim().email().max(254),
  courseUrl: z.string().trim().url().startsWith("https://"),
  title: z.string().trim().min(1).max(300),
  listPrice: z.coerce.number().min(0).optional(),
  currency: z
    .string()
    .trim()
    .regex(/^[A-Z]{3}$/)
    .optional(),
  advertisedPrice: z.coerce.number().min(0).optional(),
  couponCode: z.string().trim().max(64).optional().or(z.literal("")),
  couponExpiresAt: z.string().datetime().optional().or(z.literal("")),
  attestsOwnership: z.literal(true, { message: "You must confirm you own or represent this course" }),
  turnstileToken: z.string().min(1, "Captcha verification is required"),
});
export type InstructorSubmissionInput = z.infer<typeof instructorSubmissionSchema>;
