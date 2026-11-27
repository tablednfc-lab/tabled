import "server-only";
import { v2 as cloudinary } from "cloudinary";

let configured = false;

function ensureConfigured() {
  if (configured) return true;
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();
  if (!cloudName || !apiKey || !apiSecret) return false;

  cloudinary.config({
    cloud_name: cloudName,
    api_key: apiKey,
    api_secret: apiSecret,
    secure: true,
  });
  configured = true;
  return true;
}

export function imageUploadsConfigured() {
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME?.trim() &&
      process.env.CLOUDINARY_API_KEY?.trim() &&
      process.env.CLOUDINARY_API_SECRET?.trim(),
  );
}

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export const ACCEPTED_IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
  "image/heic",
  "image/heif",
] as const;

export type UploadKind = "logo" | "cover" | "item";

export type UploadResult =
  | { ok: true; url: string; publicId: string }
  | { ok: false; message: string };

const TRANSFORMS: Record<UploadKind, string> = {
  logo: "c_fill,g_center,w_400,h_400,q_auto,f_auto",
  cover: "c_fill,g_center,w_1600,h_800,q_auto,f_auto",
  item: "c_fill,g_center,w_900,h_675,q_auto,f_auto",
};

function deliveryUrl(secureUrl: string, kind: UploadKind) {
  return secureUrl.replace("/upload/", `/upload/${TRANSFORMS[kind]}/`);
}

export async function uploadRestaurantImage({
  file,
  restaurantId,
  kind,
}: {
  file: File;
  restaurantId: string;
  kind: UploadKind;
}): Promise<UploadResult> {
  if (!ensureConfigured()) {
    return { ok: false, message: "Image uploads are not configured yet." };
  }

  if (file.size === 0) {
    return { ok: false, message: "That file is empty. Choose a photo." };
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return {
      ok: false,
      message: "That photo is larger than 5 MB. Choose a smaller image.",
    };
  }
  if (!ACCEPTED_IMAGE_TYPES.includes(file.type as (typeof ACCEPTED_IMAGE_TYPES)[number])) {
    return {
      ok: false,
      message: "Use a JPG, PNG, WebP or HEIC photo.",
    };
  }

  const buffer = Buffer.from(await file.arrayBuffer());

  try {
    const uploaded = await new Promise<{ secure_url: string; public_id: string }>(
      (resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream(
          {
            folder: `tabled/${restaurantId}`,
            resource_type: "image",
          },
          (error, result) => {
            if (error || !result) {
              reject(error ?? new Error("Upload failed"));
              return;
            }
            resolve({ secure_url: result.secure_url, public_id: result.public_id });
          },
        );
        stream.end(buffer);
      },
    );

    return {
      ok: true,
      url: deliveryUrl(uploaded.secure_url, kind),
      publicId: uploaded.public_id,
    };
  } catch (error) {
    console.error("Cloudinary upload failed", error);
    return {
      ok: false,
      message: "We could not upload that photo. Please try again.",
    };
  }
}

export async function deleteRestaurantImage(publicId: string | null | undefined) {
  if (!publicId || !ensureConfigured()) return;
  try {
    await cloudinary.uploader.destroy(publicId, { resource_type: "image" });
  } catch (error) {
    console.error("Cloudinary delete failed", error);
  }
}
