import "dotenv/config";

export function requireEnv(name: string): string {
  const value = process.env[name];

  if (!value || value.trim() === "") {
    throw new Error(`Missing required env var: ${name}`);
  }

  return value.trim();
}

export function optionalEnv(name: string, fallback?: string): string | undefined {
  const value = process.env[name]?.trim();

  if (value) return value;
  
  return fallback;
}

export const ENTRY_POINT_V07 =
  optionalEnv("ENTRY_POINT_ADDRESS", "0x0000000071727De22E9d8BAf0edAc6f37da032")!;