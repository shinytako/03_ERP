function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Falta la variable de entorno ${name}.`);
  }
  return value;
}

export function appOrigin(): string {
  return process.env.APP_ORIGIN ?? "https://localhost";
}

export function loginCsrfSecret(): string {
  return required("LOGIN_CSRF_SECRET");
}

export function databaseUrlApp(): string {
  return required("DATABASE_URL_APP");
}

export function databaseUrlMigrator(): string {
  return required("DATABASE_URL_MIGRATOR");
}

export function databaseUrlSuper(): string {
  return required("DATABASE_URL_SUPER");
}

export function valkeyUrl(): string {
  return required("VALKEY_URL");
}

export function s3Endpoint(): string {
  return required("S3_ENDPOINT");
}

export function s3Region(): string {
  return required("S3_REGION");
}

export function s3Bucket(): string {
  return required("S3_BUCKET");
}

export function s3AccessKeyId(): string {
  return required("S3_ACCESS_KEY_ID");
}

export function s3SecretAccessKey(): string {
  return required("S3_SECRET_ACCESS_KEY");
}
