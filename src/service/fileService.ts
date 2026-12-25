import fs from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";
import { fileStoragePath } from "../utils/fileStoragePath";

type StorageFolder = "chats" | "profiles" | "temp";

const RANDOM_FILE_NAME =
  /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}(\.[a-z0-9]{1,10})?$/;

export const fileService = {
  // Creates a name that cannot be guessed, and keeps only a simple extension
  createFileName: function (originalName: string) {
    const extension = path.extname(originalName).toLowerCase();
    return randomUUID() + (/^\.[a-z0-9]{1,10}$/.test(extension) ? extension : "");
  },
  isRandomFileName: function (fileName: string) {
    return RANDOM_FILE_NAME.test(fileName);
  },
  // Accepts a plain file name only, never a path or a hidden file
  isSafeFileName: function (fileName: unknown): fileName is string {
    return (
      typeof fileName === "string" &&
      fileName.length > 0 &&
      fileName.length <= 200 &&
      !fileName.startsWith(".") &&
      !/[/\\\x00-\x1f]/.test(fileName)
    );
  },
  getFilePath: function (folder: StorageFolder, fileName: string) {
    return path.join(fileStoragePath, folder, fileName);
  },
  deleteFile: async function (folder: StorageFolder, fileName: unknown) {
    if (!fileService.isSafeFileName(fileName)) return;

    await fs.rm(fileService.getFilePath(folder, fileName), { force: true });
  },
};
