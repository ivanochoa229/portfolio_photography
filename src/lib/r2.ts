import { AwsClient } from "aws4fetch";

export const SIZES = {
  sm: 480,
  md: 1280,
  lg: 2400,
} as const;
export type SizeName = keyof typeof SIZES;
export const SIZE_NAMES = Object.keys(SIZES) as SizeName[];

type R2Env = {
  R2_ACCOUNT_ID: string;
  R2_ACCESS_KEY_ID: string;
  R2_SECRET_ACCESS_KEY: string;
  R2_BUCKET_NAME: string;
};

/** URL prefirmada para PUT directo desde el navegador a R2. */
export async function presignPut(env: R2Env, key: string, expiresIn = 600) {
  const client = new AwsClient({
    accessKeyId: env.R2_ACCESS_KEY_ID,
    secretAccessKey: env.R2_SECRET_ACCESS_KEY,
    service: "s3",
    region: "auto",
  });

  const url = new URL(
    `https://${env.R2_BUCKET_NAME}.${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${key}`,
  );
  url.searchParams.set("X-Amz-Expires", String(expiresIn));

  const signed = await client.sign(new Request(url, { method: "PUT" }), {
    aws: { signQuery: true },
  });
  return signed.url;
}

export function keysFor(baseKey: string) {
  return SIZE_NAMES.map((s) => `${baseKey}/${s}.webp`);
}

/** URLs públicas + srcset para una foto. */
export function imageUrls(publicBase: string, baseKey: string) {
  const u = (s: SizeName) => `${publicBase}/${baseKey}/${s}.webp`;
  return {
    sm: u("sm"),
    md: u("md"),
    lg: u("lg"),
    srcset: SIZE_NAMES.map((s) => `${u(s)} ${SIZES[s]}w`).join(", "),
  };
}
