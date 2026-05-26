type SecretValue = {
  SecretString?: string;
};

export type VapiEnvCredentials = {
  publicApiKey: string;
  privateApiKey: string;
};

export const getVapiEnvStatus = () => {
  const publicApiKey = process.env.VAPI_PUBLIC_API_KEY?.trim() ?? "";
  const privateApiKey = process.env.VAPI_PRIVATE_API_KEY?.trim() ?? "";
  const missing: string[] = [];

  if (!publicApiKey) missing.push("VAPI_PUBLIC_API_KEY");
  if (!privateApiKey) missing.push("VAPI_PRIVATE_API_KEY");

  return {
    configured: missing.length === 0,
    missing,
    publicApiKey,
    privateApiKey,
  };
};

export const getVapiEnvCredentials = (): VapiEnvCredentials | null => {
  const status = getVapiEnvStatus();
  if (!status.configured) return null;
  return {
    publicApiKey: status.publicApiKey,
    privateApiKey: status.privateApiKey,
  };
};

export async function getSecretValue(secretName: string): Promise<SecretValue> {
  if (secretName === "env/vapi") {
    const credentials = getVapiEnvCredentials();
    return {
      SecretString: credentials ? JSON.stringify(credentials) : undefined,
    };
  }

  throw new Error(
    "Secret storage is disabled. Configure integration credentials with Convex environment variables.",
  );
}

export async function upsertSecret(
  secretName: string,
  secretValue: Record<string, unknown>,
): Promise<void> {
  void secretName;
  void secretValue;
  throw new Error(
    "Secret storage is disabled. Configure integration credentials with Convex environment variables.",
  );
}

export function parseSecretString<T = Record<string, unknown>>(
  secret: SecretValue,
): T | null {
  if (secret.SecretString) {
    try {
      return JSON.parse(secret.SecretString) as T;
    } catch (error) {
      console.error("Failed to parse secret string:", error);
      return null;
    }
  }
  return null;
}
