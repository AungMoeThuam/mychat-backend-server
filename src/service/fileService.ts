import fs from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";
import ffmpeg from "fluent-ffmpeg";
import { fileStoragePath } from "../utils/fileStoragePath";

type StorageFolder = "chats" | "profiles" | "temp";

const RANDOM_FILE_NAME =
  /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}(\.[a-z0-9]{1,10})?$/;

function isH264Video(filePath: string): Promise<boolean> {
  return new Promise((resolve, reject) => {
    ffmpeg.ffprobe(filePath, (error, data) => {
      if (error) return reject(error);
      const video = data.streams.find((s) => s.codec_type === "video");
      resolve(video?.codec_name === "h264");
    });
  });
}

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
  // Replaces the compressed video with the original when compression did not
  // make it smaller. Only H.264 originals are used, because some browsers
  // cannot play other formats.
  keepSmallerVideo: async function (fileName: string) {
    const originalPath = fileService.getFilePath("temp", fileName);
    const compressedPath = fileService.getFilePath("chats", fileName);
    const [original, compressed] = await Promise.all([
      fs.stat(originalPath),
      fs.stat(compressedPath),
    ]);
    if (compressed.size < original.size) return;

    if (await isH264Video(originalPath))
      await fs.rename(originalPath, compressedPath);
  },
};
