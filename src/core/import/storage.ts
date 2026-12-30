import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import {
  s3AccessKeyId,
  s3Bucket,
  s3Endpoint,
  s3Region,
  s3SecretAccessKey,
} from "../env.ts";
import { IMPORT_SIGNED_URL_SECONDS } from "./limits.ts";

let client: S3Client | undefined;
let bucketReady = false;

function s3(): S3Client {
  client ??= new S3Client({
    region: s3Region(),
    endpoint: s3Endpoint(),
    forcePathStyle: true,
    credentials: {
      accessKeyId: s3AccessKeyId(),
      secretAccessKey: s3SecretAccessKey(),
    },
  });
  return client;
}

export function importObjectKey(tenantId: string, objectId: string): string {
  return `${tenantId}/${objectId}`;
}

export async function ensureImportBucket(): Promise<void> {
  if (bucketReady) {
    return;
  }
  const bucket = s3Bucket();
  try {
    await s3().send(new HeadBucketCommand({ Bucket: bucket }));
  } catch {
    await s3().send(new CreateBucketCommand({ Bucket: bucket }));
  }
  bucketReady = true;
}

export async function putImportObject(key: string, bytes: Buffer, contentType: string): Promise<void> {
  await ensureImportBucket();
  await s3().send(
    new PutObjectCommand({
      Bucket: s3Bucket(),
      Key: key,
      Body: bytes,
      ContentType: contentType,
    }),
  );
}

export async function deleteImportObject(key: string): Promise<void> {
  await ensureImportBucket();
  await s3().send(
    new DeleteObjectCommand({
      Bucket: s3Bucket(),
      Key: key,
    }),
  );
}

export async function signedImportUrl(key: string): Promise<string> {
  await ensureImportBucket();
  return getSignedUrl(
    s3(),
    new GetObjectCommand({
      Bucket: s3Bucket(),
      Key: key,
    }),
    { expiresIn: IMPORT_SIGNED_URL_SECONDS },
  );
}

export async function listImportObjects(): Promise<Array<{ key: string; lastModified: Date | undefined }>> {
  await ensureImportBucket();
  const listed: Array<{ key: string; lastModified: Date | undefined }> = [];
  let token: string | undefined;
  do {
    const page = await s3().send(
      new ListObjectsV2Command({
        Bucket: s3Bucket(),
        ContinuationToken: token,
      }),
    );
    for (const item of page.Contents ?? []) {
      if (item.Key) {
        listed.push({ key: item.Key, lastModified: item.LastModified });
      }
    }
    token = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (token);
  return listed;
}

export async function downloadImportObject(key: string): Promise<Buffer> {
  const url = await signedImportUrl(key);
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error("No se pudo descargar el archivo firmado.");
  }
  return Buffer.from(await response.arrayBuffer());
}
