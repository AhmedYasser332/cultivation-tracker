import { z } from 'zod';

const EnvSchema = z
  .object({
    APP_ORIGIN: z
      .string()
      .url()
      .transform((v) => new URL(v).origin),
    AUTH_REQUIRED: z
      .enum(['true', 'false'])
      .optional()
      .default('false')
      .transform((v) => v === 'true'),
    NOVEL_GATE_AUTH_REQUIRED: z
      .enum(['true', 'false'])
      .optional()
      .transform((v) => (v === undefined ? undefined : v === 'true')),
    FORCE_RESET_OWNER_PASSWORD: z
      .enum(['true', 'false'])
      .optional()
      .default('false')
      .transform((v) => v === 'true'),
    SUPABASE_URL: z.string().url(),
    SUPABASE_SERVICE_ROLE_KEY: z.string().min(20),
    VAULT_BACKUP_KEY: z.string().regex(/^[0-9a-fA-F]{64}$/).optional().or(z.literal('')),
    APP_ENCRYPTION_KEY: z
      .string()
      .regex(/^[0-9a-fA-F]{64}$/, 'APP_ENCRYPTION_KEY must be a 64-char hex string (32 bytes)'),
    CULTIVATION_GATE_SECRET: z.string().min(32, 'CULTIVATION_GATE_SECRET must be >= 32 chars'),
    CRON_SECRET: z.string().min(32, 'CRON_SECRET must be >= 32 chars'),
    OWNER_PASSWORD_HASH: z
      .string()
      .regex(/^scrypt\$\d+\$\d+\$\d+\$[0-9a-fA-F]+\$[0-9a-fA-F]+$/, 'Invalid scrypt hash format')
      .optional()
      .or(z.literal(''))
      .transform((v) => (v ? v : undefined)),
    NOVEL_HEALTH_URL: z.string().url().optional().or(z.literal('')).transform((v) => (v ? v : undefined)),
    NOVEL_HEALTH_SECRET: z.string().min(16).optional().or(z.literal('')).transform((v) => (v ? v : undefined)),
  })
  .superRefine((data, ctx) => {
    if (data.AUTH_REQUIRED && !data.OWNER_PASSWORD_HASH) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['OWNER_PASSWORD_HASH'],
        message: 'OWNER_PASSWORD_HASH is required when AUTH_REQUIRED=true',
      });
    }
  });

export type ServerEnv = z.infer<typeof EnvSchema>;

let cachedEnv: ServerEnv | null = null;

/**
 * Strictly lazy runtime environment loader. Never evaluated at module import time
 * so secret-free multi-stage `docker build` (`next build`) never fails during route collection.
 */
export function getEnv(): ServerEnv {
  if (cachedEnv) return cachedEnv;
  const parsed = EnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((i) => `${i.path.join('.')}: ${i.message}`)
      .join('; ');
    throw new Error(`Invalid server environment configuration: ${details}`);
  }
  cachedEnv = parsed.data;
  return cachedEnv;
}

export function resetEnvCacheForTests(): void {
  cachedEnv = null;
}

export function isHttpsOrigin(origin: string): boolean {
  return origin.startsWith('https://');
}

export function isLoopbackOrigin(origin: string): boolean {
  try {
    const u = new URL(origin);
    return (
      u.protocol === 'http:' &&
      (u.hostname === '127.0.0.1' || u.hostname === 'localhost' || u.hostname === '::1')
    );
  } catch {
    return false;
  }
}
