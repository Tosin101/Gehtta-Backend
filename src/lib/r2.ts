import crypto from "crypto";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { env, requireConfigured } from "../config/env";

// Cloudflare R2 is S3-compatible, so the AWS SDK works against it —
// just point it at R2's endpoint instead of AWS's.
function getClient() {
  requireConfigured(env.R2_ACCOUNT_ID, "R2_ACCOUNT_ID");
  requireConfigured(env.R2_ACCESS_KEY_ID, "R2_ACCESS_KEY_ID");
  requireConfigured(env.R2_SECRET_ACCESS_KEY, "R2_SECRET_ACCESS_KEY");

  return new S3Client({
    region: "auto",
    endpoint: `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: env.R2_ACCESS_KEY_ID,
      secretAccessKey: env.R2_SECRET_ACCESS_KEY,
    },
  });
}

export type UploadFolder = "profile-photos" | "voice-intros" | "id-documents";

/**
 * Returns a short-lived URL the frontend can PUT a file to directly —
 * the file never passes through our own server, which keeps large voice/
 * photo uploads fast and cheap.
 *
 * Flow: backend generates this URL -> frontend uploads directly to R2 ->
 * frontend tells backend "done", backend saves the permanent URL.
 */
export async function getPresignedUploadUrl(
  folder: UploadFolder,
  userId: string,
  fileExtension: string
) {
  const client = getClient();
  // Random name, so nobody can work out a hidden photo's address from a user id.
  const key = `${folder}/${userId}/${crypto.randomUUID()}.${fileExtension.replace(/^\./, "")}`;

  const command = new PutObjectCommand({
    Bucket: env.R2_BUCKET_NAME,
    Key: key,
  });

  const uploadUrl = await getSignedUrl(client, command, { expiresIn: 300 }); // 5 minutes
  const publicUrl = `${requireConfigured(env.R2_PUBLIC_URL, "R2_PUBLIC_URL")}/${key}`;

  return { uploadUrl, publicUrl, key };
}
