import fs from "fs/promises";
import path from "path";
import { fileStoragePath } from "../utils/fileStoragePath";

type StorageFolder = "chats" | "profiles" | "temp";

export const fileService = {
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
