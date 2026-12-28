import { z } from "zod";

const configSchema = z.object({
  host: z.string().default("0.0.0.0"),
  port: z.coerce.number().int().positive().default(3000),
  databaseUrl: z.string().default("./data/gateway.sqlite"),
  encryptionKey: z.string().regex(/^[0-9a-fA-F]{64}$/, "ENCRYPTION_KEY must contain exactly 64 hexadecimal characters"),
  bootstrapApiKey: z.string().min(16, "BOOTSTRAP_API_KEY must be at least 16 characters"),
  adminCookieSecure: z.boolean().default(false),
  myInvoisSandboxUrl: z.url().default("https://preprod-api.myinvois.hasil.gov.my"),
  myInvoisProductionUrl: z.url().default("https://api.myinvois.hasil.gov.my"),
  consolidationCron: z.string().default("0 0 1-7 * *")
});

export type GatewayConfig = z.infer<typeof configSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): GatewayConfig {
  return configSchema.parse({
    host: env.HOST,
    port: env.PORT,
    databaseUrl: env.DATABASE_URL,
    encryptionKey: env.ENCRYPTION_KEY,
    bootstrapApiKey: env.BOOTSTRAP_API_KEY,
    adminCookieSecure: env.ADMIN_COOKIE_SECURE === undefined
      ? env.NODE_ENV === "production"
      : env.ADMIN_COOKIE_SECURE.toLowerCase() === "true",
    myInvoisSandboxUrl: env.MYINVOIS_SANDBOX_URL,
    myInvoisProductionUrl: env.MYINVOIS_PRODUCTION_URL,
    consolidationCron: env.CONSOLIDATION_CRON
  });
}
