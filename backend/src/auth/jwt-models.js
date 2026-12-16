import { Schema } from "mongoose";
export async function jwtModels(db) {
  const credential = new Schema(
    {
      _id: { type: String, required: true },
      hash: { type: String, default: null, select: false },
      verified: { type: Boolean, required: true, default: false },
      version: { type: Number, required: true, default: 0 },
    },
    { versionKey: false },
  );
  const session = new Schema(
    {
      _id: { type: String, required: true },
      userId: { type: String, required: true, index: true },
      version: { type: Number, required: true },
      refreshHash: { type: String, required: true, select: false },
      expiresAt: { type: Date, required: true, expires: 0 },
    },
    { versionKey: false },
  );
  const reset = new Schema(
    {
      _id: { type: String, required: true },
      digest: { type: String, required: true, unique: true, select: false },
      issuedAt: { type: Date, required: true },
      expiresAt: { type: Date, required: true, expires: 0 },
    },
    { versionKey: false },
  );
  const models = {
    credentials: db.model("PasswordCredential", credential, "password_credentials"),
    sessions: db.model("AuthSession", session, "auth_sessions"),
    resets: db.model("PasswordLink", reset, "password_links"),
  };
  for (const model of Object.values(models)) {
    await model.createCollection();
    await model.createIndexes();
  }
  return models;
}
