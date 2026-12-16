import multer from "multer";
import { coverFormats, maxCoverBytes } from "../services/cover-storage.js";
import { ApiError } from "../utils/api-error.js";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maxCoverBytes, files: 1, fields: 0, parts: 2, headerPairs: 30 },
  fileFilter: (_req, file, callback) => {
    if (!Object.hasOwn(coverFormats, file.mimetype)) {
      return callback(new ApiError(400, "INVALID_COVER", "Use JPEG, PNG, or WebP."));
    }
    callback(null, true);
  },
}).single("cover");

export function coverUpload(req, res, next) {
  if (!req.is("multipart/form-data"))
    return next(new ApiError(415, "MULTIPART_REQUIRED", "Send a multipart cover upload."));
  upload(req, res, (error) => {
    if (error instanceof ApiError) return next(error);
    if (error?.code === "LIMIT_FILE_SIZE")
      return next(new ApiError(413, "COVER_TOO_LARGE", "Book covers must be at most 2 MiB."));
    if (error || !req.file)
      return next(
        new ApiError(400, "INVALID_COVER_UPLOAD", "Send exactly one image in the cover field."),
      );
    next();
  });
}
