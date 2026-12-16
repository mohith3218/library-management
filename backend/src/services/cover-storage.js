import { v2 as cloudinary } from "cloudinary";
import sharp from "sharp";
import { ApiError } from "../utils/api-error.js";

export const maxCoverBytes = 2 * 1024 * 1024;
export const coverFormats = { "image/jpeg": "jpeg", "image/png": "png", "image/webp": "webp" };
export const coverUnavailable = () =>
  new ApiError(503, "COVER_STORAGE_UNAVAILABLE", "Cover storage is unavailable.");

export async function normalizeCover(file) {
  try {
    const image = sharp(file.buffer, { limitInputPixels: 12_000_000, failOn: "warning" });
    const metadata = await image.metadata();
    if (
      !coverFormats[file.mimetype] ||
      metadata.format !== coverFormats[file.mimetype] ||
      (metadata.pages ?? 1) !== 1
    )
      throw Error();
    const data = await image
      .rotate()
      .resize(1000, 1500, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer();
    if (data.length > maxCoverBytes) throw Error();
    return data;
  } catch {
    throw new ApiError(400, "INVALID_COVER", "Upload a valid JPEG, PNG, or WebP cover.");
  }
}

const publicId = (id) => "libflow360/covers/" + id;
const cloudOptions = { resource_type: "image", type: "authenticated" };

export function createCoverStorage(models, env = process.env) {
  const stores = {
    mongo: {
      async put(id, data) {
        await models.coverAssets.updateOne({ _id: id, state: "pending" }, { $set: { data } });
      },
      async read(id) {
        const asset = await models.coverAssets.findById(id).select("+data");
        if (!asset?.data) throw coverUnavailable();
        return asset.data;
      },
      async remove() {},
    },
  };
  const fields = [
    env.LIBFLOW_CLOUDINARY_CLOUD_NAME,
    env.LIBFLOW_CLOUDINARY_API_KEY,
    env.LIBFLOW_CLOUDINARY_API_SECRET,
  ];
  if (!fields.some(Boolean)) return { mode: "mongo", stores };
  if (fields.some((value) => !value) || !/^[a-zA-Z0-9_-]+$/.test(fields[0]))
    throw new Error(
      "Supply all three Cloudinary settings or leave them blank for MongoDB cover storage.",
    );
  cloudinary.config({
    cloud_name: fields[0],
    api_key: fields[1],
    api_secret: fields[2],
    secure: true,
  });
  stores.cloudinary = {
    put(id, data) {
      return new Promise((resolve, reject) => {
        cloudinary.uploader
          .upload_stream(
            {
              ...cloudOptions,
              public_id: publicId(id),
              overwrite: false,
              format: "webp",
              timeout: 30000,
            },
            (error, result) =>
              error || result?.public_id !== publicId(id) ? reject(coverUnavailable()) : resolve(),
          )
          .end(data);
      });
    },
    async read(id) {
      const url = cloudinary.url(publicId(id), {
        ...cloudOptions,
        sign_url: true,
        secure: true,
        format: "webp",
      });
      const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(15000) });
      if (
        !response.ok ||
        response.headers.get("content-type")?.split(";")[0] !== "image/webp" ||
        !response.body
      )
        throw coverUnavailable();
      const chunks = [];
      let size = 0;
      for await (const chunk of response.body) {
        size += chunk.length;
        if (size > maxCoverBytes) throw coverUnavailable();
        chunks.push(chunk);
      }
      return Buffer.concat(chunks);
    },
    async remove(id) {
      const { result } = await cloudinary.uploader.destroy(publicId(id), {
        ...cloudOptions,
        invalidate: true,
        timeout: 30000,
      });
      if (!["ok", "not found"].includes(result)) throw coverUnavailable();
    },
  };
  return { mode: "cloudinary", stores };
}
