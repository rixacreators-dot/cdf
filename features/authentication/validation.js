import { z } from 'zod';

export const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, 'Email address is required.')
    .email('Please enter a valid email address.')
    .max(254, 'Email address is too long.')
    .transform((val) => val.toLowerCase()),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters.')
    .max(128, 'Password exceeds maximum length.'),
  rememberMe: z.boolean().optional().default(false),
});

export const signupSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Full name must be at least 2 characters.')
      .max(80, 'Full name must be 80 characters or fewer.'),
    email: z
      .string()
      .trim()
      .min(1, 'Email address is required.')
      .email('Please enter a valid email address.')
      .max(254, 'Email address is too long.')
      .transform((val) => val.toLowerCase()),
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters.')
      .max(128, 'Password exceeds maximum length.'),
    confirmPassword: z
      .string()
      .min(8, 'Please confirm your password.')
      .max(128),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match.',
    path: ['confirmPassword'],
  });

export const presignUploadSchema = z.object({
  filename: z.string().trim().min(1).max(180),
  contentType: z.string().trim().min(1).max(120),
  sizeBytes: z.number().int().positive().max(100 * 1024 * 1024),
  assetKind: z.enum([
    'SKETCH_ORIGINAL',
    'REFERENCE_PHOTO',
    'REFINED_2D',
    'MODEL_3D_GLB',
    'TEXTURE_MAP',
    'ANIMATION_CLIP',
    'COURSE_MEDIA',
    'CERTIFICATE_PDF',
  ]),
  submissionId: z.string().trim().min(1).optional(),
});
