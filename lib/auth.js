import NextAuth, { CredentialsSignin } from 'next-auth';
import Credentials from 'next-auth/providers/credentials';
import { authConfig } from '@/lib/auth.config';
import { isDatabaseConfigured, prisma } from '@/lib/prisma';
import { verifyPassword } from '@/features/authentication/password';
import { loginSchema } from '@/features/authentication/validation';
import {
  checkAuthRateLimit,
  clearAuthRateLimit,
  recordFailedAuthAttempt,
} from '@/features/authentication/rate-limit';

class InvalidCredentialsError extends CredentialsSignin {
  code = 'invalid_credentials';
}

class RateLimitedError extends CredentialsSignin {
  code = 'rate_limited';
}

class DatabaseUnconfiguredError extends CredentialsSignin {
  code = 'database_unconfigured';
}

class DatabaseSchemaError extends CredentialsSignin {
  code = 'database_schema_missing';
}

class DatabaseConnectionError extends CredentialsSignin {
  code = 'database_connection_failed';
}

class AuthSecretMissingError extends CredentialsSignin {
  code = 'auth_secret_missing';
}

class ValidationAuthError extends CredentialsSignin {
  code = 'validation_error';
}

function extractClientIp(request) {
  if (!request?.headers) return 'unknown';
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    return forwarded.split(',')[0].trim();
  }
  return request.headers.get('x-real-ip') || 'unknown';
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      name: 'RIXA Credentials',
      credentials: {
        email: { label: 'Email', type: 'email' },
        password: { label: 'Password', type: 'password' },
        rememberMe: { label: 'Remember me', type: 'text' },
      },
      async authorize(rawCredentials, request) {
        if (!isDatabaseConfigured()) {
          throw new DatabaseUnconfiguredError();
        }

        if (!(process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET || '').trim()) {
          throw new AuthSecretMissingError();
        }

        const parsed = loginSchema.safeParse({
          email: rawCredentials?.email ?? '',
          password: rawCredentials?.password ?? '',
          rememberMe:
            rawCredentials?.rememberMe === true ||
            rawCredentials?.rememberMe === 'true',
        });

        if (!parsed.success) {
          throw new ValidationAuthError();
        }

        const { email, password, rememberMe } = parsed.data;
        const ip = extractClientIp(request);

        const rateLimit = checkAuthRateLimit({ ip, email });
        if (!rateLimit.allowed) {
          throw new RateLimitedError();
        }

        let user;
        try {
          user = await prisma.user.findUnique({
            where: { email },
            select: {
              id: true,
              name: true,
              email: true,
              passwordHash: true,
              role: true,
            },
          });
        } catch (error) {
          console.error('[RIXA Auth DB Error]', {
            code: error?.code,
            name: error?.name,
            message: error?.message,
          });
          if (error?.code === 'P2021' || error?.code === 'P2022') {
            throw new DatabaseSchemaError();
          }
          throw new DatabaseConnectionError();
        }

        if (!user) {
          recordFailedAuthAttempt({ ip, email });
          throw new InvalidCredentialsError();
        }

        const isValid = await verifyPassword(user.passwordHash, password);
        if (!isValid) {
          recordFailedAuthAttempt({ ip, email });
          throw new InvalidCredentialsError();
        }

        clearAuthRateLimit({ email });

        return {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          rememberMe,
        };
      },
    }),
  ],
});
